import { auditDirectory } from "../business/directory-audit.js";
import type {
  AuthorizedRecordFacts,
  ReadOnlyQueries,
} from "../business/business-authority-resolver.js";
import type { BusinessTransaction } from "../platform/business-transaction.js";
import { allocatePlatformId } from "../platform/id-allocator.js";
import { isPlatformId } from "../platform/platform-id.js";
import {
  CommandFailure,
  objectInput,
  type ProtectedCommand,
} from "../platform/protected-commands.js";

const methods = ["qr", "location", "selfie", "confirmation"] as const;
export type AttendanceMethod = (typeof methods)[number];
type PunchRules = { all: AttendanceMethod[]; any: AttendanceMethod[][] };
type LocationRule = {
  latitudeE6: number;
  longitudeE6: number;
  radiusMeters: number;
  maxAccuracyMeters: number;
  maxAgeSeconds: number;
};
export interface AttendancePolicy {
  checkIn: PunchRules;
  checkOut: PunchRules;
  location?: LocationRule;
  selfieMaxAgeSeconds?: number;
}
type BindingKind = "business" | "role" | "person";
interface PolicyRow {
  id: string;
  binding_kind: BindingKind;
  binding_id: string;
  revision: number;
  priority: number;
  rules: AttendancePolicy;
}
export interface AttendancePolicySnapshot {
  policyId: string;
  revision: number;
  source: BindingKind;
  timezone: string;
  rules: AttendancePolicy;
}

const invalid = () => new CommandFailure(422, "INVALID_ATTENDANCE_POLICY");

function method(value: unknown): value is AttendanceMethod {
  return methods.some((known) => known === value);
}

function list(input: unknown) {
  if (
    !Array.isArray(input) ||
    input.length > methods.length ||
    !input.every(method) ||
    new Set(input).size !== input.length
  )
    throw invalid();
  return input.slice().sort() as AttendanceMethod[];
}

function punchRules(input: unknown): PunchRules {
  const row = objectInput(input);
  if (
    Object.keys(row).length !== 2 ||
    !Array.isArray(row.any) ||
    row.any.length > methods.length
  )
    throw invalid();
  const all = list(row.all);
  const any = row.any.map(list);
  if (
    (all.length === 0 && any.length === 0) ||
    any.some(
      (group) => group.length < 2 || group.some((item) => all.includes(item)),
    ) ||
    new Set(any.map((group) => group.join(","))).size !== any.length
  )
    throw invalid();
  return {
    all,
    any: any.sort((a, b) => a.join(",").localeCompare(b.join(","))),
  };
}

function integer(value: unknown, min: number, max: number) {
  if (
    !Number.isSafeInteger(value) ||
    Number(value) < min ||
    Number(value) > max
  )
    throw invalid();
  return Number(value);
}

export function parseAttendancePolicy(input: unknown): AttendancePolicy {
  const data = objectInput(input);
  if (
    Object.keys(data).some(
      (key) =>
        !["checkIn", "checkOut", "location", "selfieMaxAgeSeconds"].includes(
          key,
        ),
    )
  )
    throw invalid();
  const checkIn = punchRules(data.checkIn);
  const checkOut = punchRules(data.checkOut);
  const used = new Set([
    ...checkIn.all,
    ...checkIn.any.flat(),
    ...checkOut.all,
    ...checkOut.any.flat(),
  ]);
  if (
    used.has("location") !== (data.location !== undefined) ||
    used.has("selfie") !== (data.selfieMaxAgeSeconds !== undefined)
  )
    throw invalid();
  let location: LocationRule | undefined;
  if (data.location !== undefined) {
    const row = objectInput(data.location);
    if (Object.keys(row).length !== 5) throw invalid();
    location = {
      latitudeE6: integer(row.latitudeE6, -90_000_000, 90_000_000),
      longitudeE6: integer(row.longitudeE6, -180_000_000, 180_000_000),
      radiusMeters: integer(row.radiusMeters, 1, 100_000),
      maxAccuracyMeters: integer(row.maxAccuracyMeters, 1, 10_000),
      maxAgeSeconds: integer(row.maxAgeSeconds, 1, 300),
    };
  }
  return {
    checkIn,
    checkOut,
    ...(location ? { location } : {}),
    ...(used.has("selfie")
      ? { selfieMaxAgeSeconds: integer(data.selfieMaxAgeSeconds, 1, 600) }
      : {}),
  };
}

// Every required method and at least one method in each alternative group must pass.
export function attendanceMethodsSatisfied(
  rules: PunchRules,
  passed: ReadonlySet<AttendanceMethod>,
) {
  return (
    rules.all.every((item) => passed.has(item)) &&
    rules.any.every((group) => group.some((item) => passed.has(item)))
  );
}

const eligibleRoles = `
  SELECT assignment.person_id,assignment.role_id FROM op.staff_role_assignments AS assignment
  WHERE assignment.business_id=$1 AND assignment.revoked_at IS NULL
  UNION
  SELECT member.person_id,assignment.role_id FROM op.team_role_assignments AS assignment
  JOIN op.business_team_members AS member ON member.business_id=assignment.business_id AND member.team_id=assignment.team_id
  WHERE assignment.business_id=$1 AND assignment.revoked_at IS NULL`;

export const publishAttendancePolicy: ProtectedCommand = {
  id: "attendance.policy.publish@1",
  permission: "attendance.policy.publish",
  resourceKind: "attendance-policy",
  requiresRecord: false,
  allowedCallers: ["operator"],
  parse(raw) {
    const body = objectInput(raw);
    const kind = body.scope;
    if (
      Object.keys(body).some(
        (key) =>
          ![
            "scope",
            "targetId",
            "priority",
            "expectedRevision",
            "rules",
          ].includes(key),
      ) ||
      (kind !== "business" && kind !== "role" && kind !== "person") ||
      (kind === "business"
        ? body.targetId !== undefined
        : !isPlatformId(body.targetId)) ||
      (kind !== "role" && body.priority !== undefined)
    )
      throw invalid();
    const rules = parseAttendancePolicy(body.rules);
    return {
      scope: kind,
      targetId: typeof body.targetId === "string" ? body.targetId : null,
      priority: kind === "role" ? integer(body.priority, 1, 10_000) : 0,
      expectedRevision: integer(body.expectedRevision, 0, 2_147_483_646),
      rules: { ...rules },
    };
  },
  async execute(tx, { effectId, input }) {
    const kind = input.scope as BindingKind;
    const targetId = input.targetId ?? tx.businessId;
    const ids = [tx.businessId, targetId];
    const target =
      kind === "person"
        ? await tx.query(
            "SELECT 1 FROM op.business_people WHERE business_id=$1 AND id=$2 AND archived_at IS NULL AND blocked_at IS NULL",
            ids,
          )
        : kind === "role"
          ? await tx.query(
              "SELECT 1 FROM op.staff_roles WHERE business_id=$1 AND id=$2 AND archived_at IS NULL",
              ids,
            )
          : await tx.query(
              "SELECT 1 FROM op.businesses WHERE id=$1 AND status='active'",
              [tx.businessId],
            );
    if (target.rowCount !== 1) throw new CommandFailure(403, "FORBIDDEN");
    const current =
      (
        await tx.query<{ revision: number }>(
          `SELECT revision FROM op.attendance_policy_versions
       WHERE business_id=$1 AND binding_kind=$2 AND binding_id=$3 ORDER BY revision DESC LIMIT 1`,
          [tx.businessId, kind, targetId],
        )
      ).rows[0]?.revision ?? 0;
    if (current !== input.expectedRevision)
      throw new CommandFailure(412, "VERSION_CONFLICT");
    if (kind === "role") {
      const ambiguous = await tx.query(
        `WITH eligible AS (${eligibleRoles}), latest AS (
           SELECT DISTINCT ON (binding_id) binding_id,priority FROM op.attendance_policy_versions
           WHERE business_id=$1 AND binding_kind='role' AND binding_id<>$2 ORDER BY binding_id,revision DESC
         )
         SELECT 1 FROM eligible AS member JOIN eligible AS other USING (person_id)
         JOIN latest ON latest.binding_id=other.role_id
         JOIN op.staff_roles AS role ON role.business_id=$1 AND role.id=other.role_id AND role.archived_at IS NULL
         JOIN op.business_people AS person ON person.business_id=$1 AND person.id=member.person_id
         WHERE member.role_id=$2 AND latest.priority=$3 AND person.archived_at IS NULL AND person.blocked_at IS NULL LIMIT 1`,
        [tx.businessId, targetId, input.priority],
      );
      if (ambiguous.rowCount)
        throw new CommandFailure(409, "ATTENDANCE_POLICY_AMBIGUOUS");
    }
    const id = await allocatePlatformId(tx);
    const revision = current + 1;
    await tx.query(
      `INSERT INTO op.attendance_policy_versions(id,business_id,binding_kind,binding_id,revision,priority,rules,published_by,effect_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9)`,
      [
        id,
        tx.businessId,
        kind,
        targetId,
        revision,
        input.priority,
        JSON.stringify(input.rules),
        tx.actorId,
        effectId,
      ],
    );
    await auditDirectory(tx, "attendance_policy_published", id);
    return { id, revision };
  },
};

export async function attendancePersonFacts(
  tx: ReadOnlyQueries,
  businessId: string,
  personId: string,
): Promise<AuthorizedRecordFacts | undefined> {
  const row = (
    await tx.query<{ user_id: string | null }>(
      `SELECT person.user_id FROM op.business_people AS person JOIN op.businesses AS business ON business.id=person.business_id
     WHERE person.business_id=$1 AND person.id=$2 AND person.archived_at IS NULL AND person.blocked_at IS NULL
       AND business.status='active'`,
      [businessId, personId],
    )
  ).rows[0];
  if (row)
    return {
      businessId,
      resourceId: personId,
      ...(row.user_id ? { ownerUserId: row.user_id } : {}),
    };
}

export async function resolveAttendancePolicy(
  tx: BusinessTransaction,
  personId: string,
): Promise<AttendancePolicySnapshot> {
  if (
    !isPlatformId(personId) ||
    !(await attendancePersonFacts(tx, tx.businessId, personId))
  )
    throw new CommandFailure(403, "FORBIDDEN");
  const result = (
    await tx.query<PolicyRow & { timezone: string }>(
      `WITH eligible AS (${eligibleRoles}), latest AS (
       SELECT DISTINCT ON (binding_kind,binding_id) id,binding_kind,binding_id,revision,priority,rules
       FROM op.attendance_policy_versions WHERE business_id=$1 ORDER BY binding_kind,binding_id,revision DESC
     )
     SELECT latest.*,business.timezone FROM latest JOIN op.businesses AS business ON business.id=$1
     WHERE business.status='active' AND (
        (binding_kind='person' AND binding_id=$2) OR (binding_kind='business' AND binding_id=$1)
        OR (binding_kind='role' AND EXISTS (
          SELECT 1 FROM eligible JOIN op.staff_roles AS role ON role.business_id=$1 AND role.id=eligible.role_id
          WHERE eligible.person_id=$2 AND role.id=latest.binding_id AND role.archived_at IS NULL
        ))
     )
     ORDER BY CASE binding_kind WHEN 'person' THEN 1 WHEN 'role' THEN 2 ELSE 3 END,priority DESC,id LIMIT 2`,
      [tx.businessId, personId],
    )
  ).rows;
  const [head, next] = result;
  if (!head) throw new CommandFailure(409, "ATTENDANCE_POLICY_UNAVAILABLE");
  if (
    head.binding_kind === "role" &&
    next?.binding_kind === "role" &&
    head.priority === next.priority
  )
    throw new CommandFailure(409, "ATTENDANCE_POLICY_AMBIGUOUS");
  try {
    new Intl.DateTimeFormat("en", { timeZone: head.timezone });
  } catch {
    throw new CommandFailure(409, "ATTENDANCE_TIMEZONE_INVALID");
  }
  return {
    policyId: head.id,
    revision: head.revision,
    source: head.binding_kind,
    timezone: head.timezone,
    rules: parseAttendancePolicy(head.rules),
  };
}
