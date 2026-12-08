import { auditDirectory } from "../business/directory-audit.js";
import {
  DirectoryAlreadyProcessed,
  DirectoryConflict,
  directoryDigest,
  recordBusinessCommand,
} from "../business/directory-command.js";
import { evaluateScopedBusinessOperation } from "../business/business-authority-resolver.js";
import {
  contentDigest,
  hasImageKind,
  parseMediaDeclarations,
  renderWebp,
  type MediaDeclaration,
} from "../media/media-content.js";
import type { PrivateMediaStorage } from "../media/private-media-storage.js";
import {
  withVerifiedBusinessContext,
  type BusinessTransaction,
} from "../platform/business-transaction.js";
import { allocatePlatformId } from "../platform/id-allocator.js";
import { isPlatformId } from "../platform/platform-id.js";
import type { PostgresPool } from "../platform/postgres-transaction.js";
import { CommandFailure, objectInput } from "../platform/protected-commands.js";
import {
  attendanceMethodsSatisfied,
  attendancePersonFacts,
  type AttendanceMethod,
  type AttendancePolicySnapshot,
} from "./attendance-policy.js";
import { resolvePunchPolicy } from "./session-policy.js";

export type PunchDirection = "in" | "out";
type Location = {
  latitudeE6: number;
  longitudeE6: number;
  accuracyMeters: number;
  observedAt: string;
};
type Photo = Omit<MediaDeclaration, "mime"> & {
  mime: "image/jpeg" | "image/png" | "image/webp";
};
type Evidence = {
  id: string;
  person_id: string;
  actor_id: string;
  direction: PunchDirection;
  policy_id: string;
  snapshot: AttendancePolicySnapshot;
  location: Location | null;
  confirmed: boolean;
  qr_verified: boolean;
  expires_at: Date;
  photo: Photo | null;
  photo_state: "pending" | "ready" | "rejected" | null;
  photo_at: Date | null;
};

const purpose = "attendance.evidence.capture@1";
const ttl = 600;
const publicQr =
  /^b-([a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12})$/;
const component = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/;

function invalid(): never {
  throw new CommandFailure(422, "ATTENDANCE_EVIDENCE_INVALID");
}
function forbidden(): never {
  throw new CommandFailure(403, "FORBIDDEN");
}

function bounded(value: unknown, min: number, max: number) {
  if (
    !Number.isSafeInteger(value) ||
    Number(value) < min ||
    Number(value) > max
  )
    return invalid();
  return Number(value);
}

function parseLocation(input: unknown): Location {
  const value = objectInput(input);
  if (
    Object.keys(value).length !== 4 ||
    typeof value.observedAt !== "string" ||
    !component.test(value.observedAt)
  )
    return invalid();
  const instant = new Date(value.observedAt);
  if (
    !Number.isFinite(instant.getTime()) ||
    (instant.toISOString() !== value.observedAt &&
      instant.toISOString().replace(".000Z", "Z") !== value.observedAt)
  )
    return invalid();
  return {
    latitudeE6: bounded(value.latitudeE6, -90_000_000, 90_000_000),
    longitudeE6: bounded(value.longitudeE6, -180_000_000, 180_000_000),
    accuracyMeters: bounded(value.accuracyMeters, 1, 100_000),
    observedAt: instant.toISOString(),
  };
}

function parse(input: unknown) {
  const body = objectInput(input);
  const { direction, confirmed, qrCode, location, selfie } = body;
  if (
    Object.keys(body).some(
      (key) =>
        !["direction", "confirmed", "qrCode", "location", "selfie"].includes(
          key,
        ),
    ) ||
    (direction !== "in" && direction !== "out") ||
    (confirmed !== undefined && typeof confirmed !== "boolean") ||
    (qrCode !== undefined &&
      (typeof qrCode !== "string" || !publicQr.test(qrCode)))
  )
    return invalid();
  const photo =
    selfie === undefined ? undefined : parseMediaDeclarations([selfie])[0];
  if (photo && !hasImageKind(photo.mime)) return invalid();
  return {
    direction: direction as PunchDirection,
    confirmed: confirmed === true,
    qr: typeof qrCode === "string" ? publicQr.exec(qrCode)![1]! : null,
    location: location === undefined ? null : parseLocation(location),
    photo: (photo as Photo | undefined) ?? null,
  };
}

function rules(snapshot: AttendancePolicySnapshot, direction: PunchDirection) {
  return direction === "in" ? snapshot.rules.checkIn : snapshot.rules.checkOut;
}

export async function serverNow(tx: BusinessTransaction) {
  const row = (await tx.query<{ now: Date }>("SELECT clock_timestamp() AS now"))
    .rows[0];
  if (!row || !(row.now instanceof Date))
    throw new Error("Attendance clock is unavailable");
  return row.now;
}

export async function requireAttendanceAccess(
  tx: BusinessTransaction,
  personId: string,
  permission: string,
) {
  const actor = { userId: tx.actorId, caller: tx.caller, active: true };
  const subject = await attendancePersonFacts(tx, tx.businessId, personId);
  if (!subject) return forbidden();
  const choices =
    subject.ownerUserId === tx.actorId
      ? [permission + "-self", permission]
      : [permission];
  for (const name of choices) {
    const decision = await evaluateScopedBusinessOperation(
      tx,
      actor,
      tx.businessId,
      {
        permission: name,
        resourceKind: "attendance-person",
        requiresRecord: true,
        allowedCallers: ["operator"],
      },
      { resourceId: personId },
      async () => subject,
    );
    if (decision.allowed) return;
  }
  return forbidden();
}

function locationPass(
  location: Location,
  snapshot: AttendancePolicySnapshot,
  now: Date,
) {
  const permitted = snapshot.rules.location;
  if (!permitted) return false;
  const age = now.getTime() - Date.parse(location.observedAt);
  if (
    age < -2000 ||
    age > permitted.maxAgeSeconds * 1000 ||
    location.accuracyMeters > permitted.maxAccuracyMeters
  )
    return false;
  const rad = Math.PI / 180_000_000;
  const lat1 = location.latitudeE6 * rad;
  const lat2 = permitted.latitudeE6 * rad;
  const deltaLon = (permitted.longitudeE6 - location.longitudeE6) * rad;
  const value =
    Math.sin((lat2 - lat1) / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(deltaLon / 2) ** 2;
  const distance = 2 * 6_371_000 * Math.asin(Math.sqrt(Math.min(1, value)));
  return distance + location.accuracyMeters <= permitted.radiusMeters;
}

function verified(evidence: Evidence, now: Date) {
  const passed = new Set<AttendanceMethod>();
  if (evidence.expires_at <= now) return passed;
  if (evidence.confirmed) passed.add("confirmation");
  if (evidence.qr_verified) passed.add("qr");
  if (
    evidence.location &&
    locationPass(evidence.location, evidence.snapshot, now)
  )
    passed.add("location");
  if (
    evidence.photo_state === "ready" &&
    evidence.photo_at &&
    now.getTime() - evidence.photo_at.getTime() <=
      (evidence.snapshot.rules.selfieMaxAgeSeconds ?? 0) * 1000
  )
    passed.add("selfie");
  return passed;
}

function result(evidence: Evidence, now: Date) {
  const passed = verified(evidence, now);
  return {
    id: evidence.id,
    policyId: evidence.policy_id,
    expiresAt: evidence.expires_at.toISOString(),
    state:
      evidence.expires_at <= now
        ? "expired"
        : attendanceMethodsSatisfied(
              rules(evidence.snapshot, evidence.direction),
              passed,
            )
          ? "ready"
          : evidence.photo_state === "rejected"
            ? "rejected"
            : "pending",
  };
}

async function loadEvidence(
  tx: BusinessTransaction,
  personId: string,
  id: string,
  lock = false,
) {
  if (!isPlatformId(id)) return forbidden();
  const row = (
    await tx.query<Evidence>(
      `SELECT id,person_id,actor_id,direction,policy_id,snapshot,location,confirmed,qr_verified,expires_at,photo,photo_state,photo_at
       FROM op.attendance_evidence WHERE business_id=$1 AND person_id=$2 AND id=$3${lock ? " FOR UPDATE" : ""}`,
      [tx.businessId, personId, id],
    )
  ).rows[0];
  if (!row || row.actor_id !== tx.actorId) return forbidden();
  return row;
}

export async function requireReadyAttendanceEvidence(
  tx: BusinessTransaction,
  personId: string,
  direction: PunchDirection,
  id: string,
  snapshot: AttendancePolicySnapshot,
) {
  const evidence = await loadEvidence(tx, personId, id, true);
  const now = await serverNow(tx);
  if (
    evidence.policy_id !== snapshot.policyId ||
    evidence.direction !== direction ||
    evidence.snapshot.timezone !== snapshot.timezone ||
    !attendanceMethodsSatisfied(
      rules(snapshot, direction),
      verified(evidence, now),
    )
  )
    throw new CommandFailure(409, "ATTENDANCE_EVIDENCE_NOT_READY");
  return { id: evidence.id, at: now };
}

export class AttendanceEvidence {
  constructor(
    private readonly pool: PostgresPool,
    private readonly storage: PrivateMediaStorage,
    private readonly resolvePolicy: (
      tx: BusinessTransaction,
      personId: string,
      direction: PunchDirection,
    ) => Promise<AttendancePolicySnapshot> = resolvePunchPolicy,
  ) {}

  private scope<T>(
    actorId: string,
    businessId: string,
    personId: string,
    run: (tx: BusinessTransaction) => Promise<T>,
  ) {
    if (![actorId, businessId, personId].every(isPlatformId))
      return forbidden();
    return withVerifiedBusinessContext(
      this.pool,
      { actorId, businessId, caller: "operator" },
      async (tx) => {
        await requireAttendanceAccess(
          tx,
          personId,
          "attendance.evidence.capture",
        );
        return run(tx);
      },
    );
  }

  capture(
    actorId: string,
    businessId: string,
    personId: string,
    key: unknown,
    input: unknown,
  ) {
    return this.scope(actorId, businessId, personId, async (tx) => {
      if (typeof key !== "string" || !/^[A-Za-z0-9_-]{16,128}$/.test(key))
        throw new CommandFailure(400, "INVALID_REQUEST");
      const data = parse(input);
      await tx.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [
        "op:attendance:" + tx.businessId + ":" + personId,
      ]);
      const digest = directoryDigest(JSON.stringify([personId, data]));
      try {
        return await recordBusinessCommand(
          tx,
          purpose,
          directoryDigest(key),
          digest,
          async (effectId) => {
            const snapshot = await this.resolvePolicy(
              tx,
              personId,
              data.direction,
            );
            const required = rules(snapshot, data.direction);
            const uses = new Set([...required.all, ...required.any.flat()]);
            const now = await serverNow(tx);
            if (
              (data.confirmed && !uses.has("confirmation")) ||
              (data.location && !uses.has("location")) ||
              (data.photo && !uses.has("selfie")) ||
              (data.qr && !uses.has("qr"))
            )
              return invalid();
            const passed = new Set<AttendanceMethod>();
            if (data.qr) {
              const match = await tx.query(
                "SELECT 1 FROM op.businesses WHERE id=$1 AND status='active' AND customer_qr=$2::uuid",
                [tx.businessId, data.qr],
              );
              if (match.rowCount !== 1) return invalid();
              passed.add("qr");
            }
            if (data.location) {
              if (!locationPass(data.location, snapshot, now)) return invalid();
              passed.add("location");
            }
            if (data.confirmed) passed.add("confirmation");
            const potential = new Set(passed);
            if (data.photo) potential.add("selfie");
            if (!attendanceMethodsSatisfied(required, potential))
              return invalid();
            const id = await allocatePlatformId(tx);
            const expiry = new Date(now.getTime() + ttl * 1000);
            await tx.query(
              `INSERT INTO op.attendance_evidence(id,business_id,person_id,actor_id,direction,policy_id,snapshot,confirmed,
              qr_verified,location,photo,photo_state,expires_at,effect_id) VALUES($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9,$10::jsonb,$11::jsonb,$12,$13,$14)`,
              [
                id,
                tx.businessId,
                personId,
                tx.actorId,
                data.direction,
                snapshot.policyId,
                JSON.stringify(snapshot),
                data.confirmed,
                passed.has("qr"),
                data.location ? JSON.stringify(data.location) : null,
                data.photo ? JSON.stringify(data.photo) : null,
                data.photo ? "pending" : null,
                expiry,
                effectId,
              ],
            );
            await auditDirectory(tx, "attendance_evidence_captured", id);
            return {
              id,
              policyId: snapshot.policyId,
              expiresAt: expiry.toISOString(),
              state: attendanceMethodsSatisfied(required, passed)
                ? "ready"
                : "pending",
            };
          },
        );
      } catch (error) {
        if (error instanceof DirectoryConflict)
          throw new CommandFailure(409, "IDEMPOTENCY_CONFLICT");
        if (error instanceof DirectoryAlreadyProcessed)
          throw new CommandFailure(409, "ALREADY_PROCESSED");
        throw error;
      }
    });
  }

  status(actorId: string, businessId: string, personId: string, id: string) {
    return this.scope(actorId, businessId, personId, async (tx) =>
      result(await loadEvidence(tx, personId, id), await serverNow(tx)),
    );
  }

  upload(
    actorId: string,
    businessId: string,
    personId: string,
    id: string,
    length: number,
    read: () => Promise<Buffer>,
  ) {
    return this.scope(actorId, businessId, personId, async (tx) => {
      const evidence = await loadEvidence(tx, personId, id, true);
      const now = await serverNow(tx);
      const photo = evidence.photo;
      if (!photo || evidence.expires_at <= now)
        throw new CommandFailure(409, "ATTENDANCE_EVIDENCE_NOT_READY");
      if (length !== photo.bytes) return invalid();
      const bytes = await read();
      if (bytes.length !== photo.bytes || contentDigest(bytes) !== photo.digest)
        return invalid();
      if (evidence.photo_state !== "pending") return result(evidence, now);
      const used = await tx.query(
        "SELECT 1 FROM op.attendance_punches WHERE business_id=$1 AND evidence_id=$2",
        [tx.businessId, id],
      );
      if (used.rowCount)
        throw new CommandFailure(409, "ATTENDANCE_EVIDENCE_USED");
      let preview: Buffer;
      try {
        preview = await renderWebp(bytes, photo.mime);
      } catch {
        await tx.query(
          "UPDATE op.attendance_evidence SET photo_state='rejected' WHERE business_id=$1 AND id=$2",
          [tx.businessId, id],
        );
        return result({ ...evidence, photo_state: "rejected" }, now);
      }
      const root = "op/" + tx.businessId + "/" + evidence.id;
      const extension =
        photo.mime === "image/jpeg" ? "jpg" : photo.mime.split("/")[1];
      await this.storage.put(root + "/original." + extension, bytes);
      await this.storage.put(root + "/preview.webp", preview);
      await requireAttendanceAccess(
        tx,
        personId,
        "attendance.evidence.capture",
      );
      const verifiedAt = await serverNow(tx);
      if (evidence.expires_at <= verifiedAt)
        throw new CommandFailure(409, "ATTENDANCE_EVIDENCE_NOT_READY");
      await tx.query(
        "UPDATE op.attendance_evidence SET photo_state='ready',photo_at=$3 WHERE business_id=$1 AND id=$2",
        [tx.businessId, id, verifiedAt],
      );
      await auditDirectory(tx, "attendance_selfie_verified", id);
      return result(
        { ...evidence, photo_state: "ready", photo_at: verifiedAt },
        verifiedAt,
      );
    });
  }
}
