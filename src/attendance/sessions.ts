import { auditDirectory } from "../business/directory-audit.js";
import {
  DirectoryAlreadyProcessed,
  DirectoryConflict,
  directoryDigest,
  recordBusinessCommand,
} from "../business/directory-command.js";
import {
  withVerifiedBusinessContext,
  type BusinessTransaction,
} from "../platform/business-transaction.js";
import { allocatePlatformId } from "../platform/id-allocator.js";
import { isPlatformId } from "../platform/platform-id.js";
import type { PostgresPool } from "../platform/postgres-transaction.js";
import { CommandFailure, objectInput } from "../platform/protected-commands.js";
import { resolveAttendancePolicy } from "./attendance-policy.js";
import { openAttendanceSession } from "./session-policy.js";
import {
  requireAttendanceAccess,
  requireReadyAttendanceEvidence,
  serverNow,
  type PunchDirection,
} from "./evidence.js";

function localDay(instant: Date, timezone: string) {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(instant);
  return ["year", "month", "day"]
    .map((type) => parts.find((part) => part.type === type)!.value)
    .join("-");
}

async function attendanceEffect<T extends object>(
  tx: BusinessTransaction,
  personId: string,
  command: string,
  key: unknown,
  input: object,
  run: (effectId: string) => Promise<T>,
) {
  if (typeof key !== "string" || !/^[A-Za-z0-9_-]{16,128}$/.test(key))
    throw new CommandFailure(400, "INVALID_REQUEST");
  await tx.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [
    "op:attendance:" + tx.businessId + ":" + personId,
  ]);
  try {
    return await recordBusinessCommand(
      tx,
      command,
      directoryDigest(key),
      directoryDigest(JSON.stringify([personId, input])),
      run,
    );
  } catch (error) {
    if (error instanceof DirectoryConflict)
      throw new CommandFailure(409, "IDEMPOTENCY_CONFLICT");
    if (error instanceof DirectoryAlreadyProcessed)
      throw new CommandFailure(409, "ALREADY_PROCESSED");
    throw error;
  }
}

function correctedTime(value: unknown) {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(value)
  )
    throw new CommandFailure(422, "ATTENDANCE_CORRECTION_INVALID");
  const instant = new Date(value);
  if (
    !Number.isFinite(instant.getTime()) ||
    (instant.toISOString() !== value &&
      instant.toISOString().replace(".000Z", "Z") !== value)
  )
    throw new CommandFailure(422, "ATTENDANCE_CORRECTION_INVALID");
  return instant;
}

export class AttendanceSessions {
  constructor(private readonly pool: PostgresPool) {}

  private scope<T>(
    actorId: string,
    businessId: string,
    personId: string,
    permission: string,
    run: (tx: BusinessTransaction) => Promise<T>,
  ) {
    if (![actorId, businessId, personId].every(isPlatformId))
      throw new CommandFailure(403, "FORBIDDEN");
    return withVerifiedBusinessContext(
      this.pool,
      { actorId, businessId, caller: "operator" },
      async (tx) => {
        await requireAttendanceAccess(tx, personId, permission);
        return run(tx);
      },
    );
  }

  current(actorId: string, businessId: string, personId: string) {
    return this.scope(
      actorId,
      businessId,
      personId,
      "attendance.punch",
      async (tx) => {
        const row = await openAttendanceSession(tx, personId);
        return row
          ? {
              state: "open",
              sessionId: row.id,
              openedAt: row.opened_at.toISOString(),
              openedLocalDay: row.opened_local_day,
              policyId: row.snapshot.policyId,
              timezone: row.snapshot.timezone,
            }
          : { state: "closed" };
      },
    );
  }

  punch(
    actorId: string,
    businessId: string,
    personId: string,
    key: unknown,
    raw: unknown,
  ) {
    return this.scope(
      actorId,
      businessId,
      personId,
      "attendance.punch",
      async (tx) => {
        const input = objectInput(raw);
        const { direction, evidenceId, sessionId } = input;
        if (
          Object.keys(input).some(
            (key) =>
              !["direction", "evidenceId", "sessionId", "confirmed"].includes(
                key,
              ),
          ) ||
          input.confirmed !== true ||
          !isPlatformId(evidenceId) ||
          (direction !== "in" && direction !== "out") ||
          (direction === "out"
            ? !isPlatformId(sessionId)
            : sessionId !== undefined)
        )
          throw new CommandFailure(422, "ATTENDANCE_PUNCH_INVALID");
        return attendanceEffect(
          tx,
          personId,
          "attendance.punch@1",
          key,
          { direction, evidenceId, sessionId: sessionId ?? null },
          async (effectId) => {
            const session = await openAttendanceSession(tx, personId);
            if (direction === "in" && session)
              throw new CommandFailure(409, "ATTENDANCE_SESSION_ALREADY_OPEN");
            if (direction === "out" && session?.id !== sessionId)
              throw new CommandFailure(409, "ATTENDANCE_SESSION_CHANGED");
            const snapshot =
              session?.snapshot ??
              (await resolveAttendancePolicy(tx, personId));
            const evidence = await requireReadyAttendanceEvidence(
              tx,
              personId,
              direction,
              evidenceId,
              snapshot,
            );
            const used = await tx.query(
              "SELECT 1 FROM op.attendance_punches WHERE business_id=$1 AND evidence_id=$2",
              [tx.businessId, evidenceId],
            );
            if (used.rowCount)
              throw new CommandFailure(409, "ATTENDANCE_EVIDENCE_USED");
            const recordedAt = evidence.at;
            const local = localDay(recordedAt, snapshot.timezone);
            let targetId: string;
            if (session) {
              if (recordedAt < session.opened_at)
                throw new CommandFailure(409, "ATTENDANCE_CLOCK_UNAVAILABLE");
              const closed = await tx.query(
                `UPDATE op.attendance_sessions SET closed_at=$4,closed_local_day=$5::date
             WHERE business_id=$1 AND person_id=$2 AND id=$3 AND closed_at IS NULL`,
                [tx.businessId, personId, session.id, recordedAt, local],
              );
              if (closed.rowCount !== 1)
                throw new CommandFailure(409, "ATTENDANCE_SESSION_CHANGED");
              targetId = session.id;
            } else {
              targetId = await allocatePlatformId(tx);
              await tx.query(
                `INSERT INTO op.attendance_sessions(id,business_id,person_id,policy_id,snapshot,opened_at,opened_local_day)
             VALUES($1,$2,$3,$4,$5::jsonb,$6,$7::date)`,
                [
                  targetId,
                  tx.businessId,
                  personId,
                  snapshot.policyId,
                  JSON.stringify(snapshot),
                  recordedAt,
                  local,
                ],
              );
            }
            const id = await allocatePlatformId(tx);
            await tx.query(
              `INSERT INTO op.attendance_punches(id,business_id,person_id,session_id,direction,evidence_id,
             recorded_at,local_day,actor_id,effect_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8::date,$9,$10)`,
              [
                id,
                tx.businessId,
                personId,
                targetId,
                direction,
                evidenceId,
                recordedAt,
                local,
                tx.actorId,
                effectId,
              ],
            );
            await auditDirectory(
              tx,
              direction === "in"
                ? "attendance_clocked_in"
                : "attendance_clocked_out",
              id,
            );
            return {
              id,
              sessionId: targetId,
              state: direction === "in" ? "open" : "closed",
              recordedAt: recordedAt.toISOString(),
              localDay: local,
              policyId: snapshot.policyId,
            };
          },
        );
      },
    );
  }

  correct(
    actorId: string,
    businessId: string,
    personId: string,
    key: unknown,
    raw: unknown,
  ) {
    return this.scope(
      actorId,
      businessId,
      personId,
      "attendance.correct",
      async (tx) => {
        const input = objectInput(raw);
        const { punchId, expectedRevision } = input;
        const reason =
          typeof input.reason === "string" ? input.reason.trim() : "";
        if (
          Object.keys(input).length !== 4 ||
          !isPlatformId(punchId) ||
          !Number.isSafeInteger(expectedRevision) ||
          Number(expectedRevision) < 0 ||
          Number(expectedRevision) >= 2_147_483_647 ||
          !reason ||
          reason.length > 500 ||
          /[\u0000-\u001f\u007f]/.test(reason)
        )
          throw new CommandFailure(422, "ATTENDANCE_CORRECTION_INVALID");
        const correctedAt = correctedTime(input.correctedAt);
        return attendanceEffect(
          tx,
          personId,
          "attendance.correction@1",
          key,
          {
            punchId,
            expectedRevision,
            correctedAt: correctedAt.toISOString(),
            reason,
          },
          async (effectId) => {
            const rows = (
              await tx.query<{
                id: string;
                direction: PunchDirection;
                revision: number;
                effective_at: Date;
                timezone: string;
              }>(
                `SELECT punch.id,punch.direction,coalesce(correction.revision,0) AS revision,
                  coalesce(correction.corrected_at,punch.recorded_at) AS effective_at,session.snapshot->>'timezone' AS timezone
           FROM op.attendance_punches AS punch JOIN op.attendance_sessions AS session
             ON session.business_id=punch.business_id AND session.person_id=punch.person_id AND session.id=punch.session_id
           LEFT JOIN LATERAL(SELECT revision,corrected_at FROM op.attendance_punch_corrections
             WHERE business_id=$1 AND punch_id=punch.id ORDER BY revision DESC LIMIT 1) AS correction ON true
           WHERE punch.business_id=$1 AND punch.person_id=$2 AND punch.session_id=(
             SELECT session_id FROM op.attendance_punches WHERE business_id=$1 AND person_id=$2 AND id=$3
           )`,
                [tx.businessId, personId, punchId],
              )
            ).rows;
            const target = rows.find(({ id }) => id === punchId);
            if (!target) throw new CommandFailure(403, "FORBIDDEN");
            if (target.revision !== expectedRevision)
              throw new CommandFailure(412, "VERSION_CONFLICT");
            const other = rows.find(
              ({ direction }) => direction !== target.direction,
            );
            if (
              correctedAt > (await serverNow(tx)) ||
              (other &&
                (target.direction === "in"
                  ? correctedAt > other.effective_at
                  : correctedAt < other.effective_at))
            )
              throw new CommandFailure(422, "ATTENDANCE_CORRECTION_INVALID");
            const id = await allocatePlatformId(tx);
            const revision = target.revision + 1;
            const local = localDay(correctedAt, target.timezone);
            await tx.query(
              `INSERT INTO op.attendance_punch_corrections(id,business_id,person_id,punch_id,revision,corrected_at,
             local_day,reason,actor_id,effect_id) VALUES($1,$2,$3,$4,$5,$6,$7::date,$8,$9,$10)`,
              [
                id,
                tx.businessId,
                personId,
                punchId,
                revision,
                correctedAt,
                local,
                reason,
                tx.actorId,
                effectId,
              ],
            );
            await auditDirectory(tx, "attendance_punch_corrected", id);
            return {
              id,
              punchId,
              revision,
              effectiveAt: correctedAt.toISOString(),
              localDay: local,
            };
          },
        );
      },
    );
  }
}
