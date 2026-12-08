import { auditDirectory } from "../business/directory-audit.js";
import type { ReadOnlyQueries } from "../business/business-authority-resolver.js";
import { configurationLabel } from "../configuration/definition-commands.js";
import type { BusinessTransaction } from "../platform/business-transaction.js";
import { InrMoney } from "../platform/money.js";
import { allocatePlatformId } from "../platform/id-allocator.js";
import { isPlatformId } from "../platform/platform-id.js";
import {
  CommandFailure,
  objectInput,
  type CommandInput,
  type ProtectedCommand,
} from "../platform/protected-commands.js";

const operator = ["operator"] as const;
const units = ["day", "month", "year"] as const;
type Duration = { unit: (typeof units)[number]; count: number };
type Terms = {
  label: string;
  price: { currency: "INR"; minorUnits: string };
  duration: Duration;
};
type Version = {
  id: string;
  revision: number;
  created_by: string;
  label: string;
  minor_units: string;
  duration_unit: Duration["unit"];
  duration_count: number;
};

function invalid(): never {
  throw new CommandFailure(422, "SUBSCRIPTION_TERMS_INVALID");
}
function forbidden(): never {
  throw new CommandFailure(403, "FORBIDDEN");
}

function terms(raw: unknown) {
  const value = objectInput(raw);
  if (Object.keys(value).length !== 3) return invalid();
  const wire = objectInput(value.price);
  const duration = objectInput(value.duration);
  const { unit, count } = duration;
  if (
    Object.keys(wire).length !== 2 ||
    Object.keys(duration).length !== 2 ||
    !units.some((known) => known === unit) ||
    !Number.isSafeInteger(count) ||
    Number(count) < 1 ||
    Number(count) > 3650
  )
    return invalid();
  let money: InrMoney;
  try {
    money = InrMoney.fromWire(wire.currency, wire.minorUnits);
  } catch {
    return invalid();
  }
  if (money.minorUnits < 0n) return invalid();
  return {
    label: configurationLabel(value.label),
    price: money.toWire(),
    duration: { unit: String(unit), count: Number(count) },
  };
}

async function head(
  sql: ReadOnlyQueries,
  businessId: string,
  planId: string,
  revision?: number,
) {
  return (
    await sql.query<Version>(
      `SELECT version.id,version.revision,version.label,plan.created_by,version.price_minor::text AS minor_units,
      version.duration_unit,version.duration_count FROM op.subscription_plan_versions AS version
     JOIN op.subscription_plans AS plan ON plan.business_id=version.business_id AND plan.id=version.plan_id
     WHERE version.business_id=$1 AND version.plan_id=$2 AND ($3::integer IS NULL OR version.revision=$3)
     ORDER BY version.revision DESC LIMIT 1`,
      [businessId, planId, revision ?? null],
    )
  ).rows[0];
}

export async function planFacts(
  sql: ReadOnlyQueries,
  businessId: string,
  planId: string,
) {
  const row = await head(sql, businessId, planId);
  if (row)
    return {
      businessId,
      resourceId: planId,
      version: row.revision,
      ownerUserId: row.created_by,
    };
}

function wireTerms(version: Version): Terms {
  return {
    label: version.label,
    price: InrMoney.fromWire("INR", version.minor_units).toWire(),
    duration: { unit: version.duration_unit, count: version.duration_count },
  };
}

export async function readSubscriptionPlan(
  tx: BusinessTransaction,
  planId: string,
  revision?: number,
) {
  const row = await head(tx, tx.businessId, planId, revision);
  if (!row) return forbidden();
  return {
    id: planId,
    versionId: row.id,
    revision: row.revision,
    ...wireTerms(row),
  };
}

async function appendVersion(
  tx: BusinessTransaction,
  planId: string,
  revision: number,
  input: CommandInput,
  effectId: string,
) {
  const versionId = await allocatePlatformId(tx);
  const price = input.price as Terms["price"];
  const duration = input.duration as Duration;
  await tx.query(
    `INSERT INTO op.subscription_plan_versions(id,business_id,plan_id,revision,label,currency,price_minor,duration_unit,
      duration_count,authored_by,effect_id) VALUES($1,$2,$3,$4,$5,'INR',$6::bigint,$7,$8,$9,$10)`,
    [
      versionId,
      tx.businessId,
      planId,
      revision,
      input.label,
      price.minorUnits,
      duration.unit,
      duration.count,
      tx.actorId,
      effectId,
    ],
  );
  await auditDirectory(tx, "subscription_plan_version_created", versionId);
  return {
    id: planId,
    versionId,
    revision,
    label: input.label,
    price,
    duration,
  };
}

export const createSubscriptionPlan: ProtectedCommand = {
  id: "subscription.plan.create@1",
  permission: "subscription.plan.create",
  resourceKind: "subscription-plan",
  requiresRecord: false,
  allowedCallers: operator,
  parse: terms,
  async execute(tx, { input, effectId }) {
    const id = await allocatePlatformId(tx);
    await tx.query(
      "INSERT INTO op.subscription_plans (id,business_id,created_by) VALUES($1,$2,$3)",
      [id, tx.businessId, tx.actorId],
    );
    return appendVersion(tx, id, 1, input, effectId);
  },
};

export const reviseSubscriptionPlan: ProtectedCommand = {
  id: "subscription.plan.revise@1",
  permission: "subscription.plan.revise",
  resourceKind: "subscription-plan",
  requiresRecord: true,
  allowedCallers: operator,
  loadRecord: planFacts,
  parse: terms,
  authorizationFields() {
    return [];
  },
  execute(tx, { resourceId, expectedVersion, input, effectId }) {
    if (!resourceId || !expectedVersion) return invalid();
    return appendVersion(tx, resourceId, expectedVersion + 1, input, effectId);
  },
};

function localDate(value: unknown) {
  if (typeof value !== "string" || !/^\d{4}-\d\d-\d\d$/.test(value))
    return invalid();
  const date = new Date(value + "T00:00:00Z");
  if (
    !Number.isFinite(date.getTime()) ||
    date.toISOString().slice(0, 10) !== value ||
    value.startsWith("0000")
  )
    return invalid();
  return value;
}

export const draftSubscription: ProtectedCommand = {
  id: "subscription.draft.create@1",
  permission: "subscription.assignment.create",
  resourceKind: "subscription",
  requiresRecord: false,
  allowedCallers: operator,
  parse(raw) {
    const value = objectInput(raw);
    if (
      Object.keys(value).length !== 4 ||
      !isPlatformId(value.personId) ||
      !isPlatformId(value.planId) ||
      !Number.isSafeInteger(value.planRevision) ||
      Number(value.planRevision) < 1 ||
      Number(value.planRevision) > 2_147_483_647
    )
      return invalid();
    return {
      personId: value.personId,
      planId: value.planId,
      planRevision: Number(value.planRevision),
      startsOn: localDate(value.startsOn),
    };
  },
  async execute(tx, { input, effectId }) {
    const person = await tx.query(
      `SELECT 1 FROM op.business_people AS person JOIN op.person_capacities AS capacity
         ON capacity.business_id=person.business_id AND capacity.entity_id=person.id
       WHERE person.business_id=$1 AND person.id=$2 AND person.archived_at IS NULL AND person.blocked_at IS NULL
         AND capacity.capacity='customer' AND capacity.active`,
      [tx.businessId, input.personId],
    );
    if (person.rowCount !== 1) return forbidden();
    const version = await head(tx, tx.businessId, String(input.planId));
    if (!version) return forbidden();
    if (version.revision !== input.planRevision)
      throw new CommandFailure(412, "VERSION_CONFLICT");
    const id = await allocatePlatformId(tx);
    const snapshot = wireTerms(version);
    await tx.query(
      `INSERT INTO op.subscriptions(id,business_id,person_id,plan_id,plan_version_id,starts_on,terms_snapshot,created_by,effect_id)
       VALUES($1,$2,$3,$4,$5,$6::date,$7::jsonb,$8,$9)`,
      [
        id,
        tx.businessId,
        input.personId,
        input.planId,
        version.id,
        input.startsOn,
        JSON.stringify(snapshot),
        tx.actorId,
        effectId,
      ],
    );
    await auditDirectory(tx, "subscription_drafted", id);
    return {
      id,
      state: "draft",
      planVersionId: version.id,
      startsOn: input.startsOn,
      terms: snapshot,
    };
  },
};

export async function subscriptionFacts(
  sql: ReadOnlyQueries,
  businessId: string,
  id: string,
) {
  const row = (
    await sql.query<{ user_id: string | null; state: string }>(
      `SELECT person.user_id,subscription.state FROM op.subscriptions AS subscription JOIN op.business_people AS person
       ON person.business_id=subscription.business_id AND person.id=subscription.person_id
     WHERE subscription.business_id=$1 AND subscription.id=$2`,
      [businessId, id],
    )
  ).rows[0];
  if (row)
    return {
      businessId,
      resourceId: id,
      status: row.state,
      ...(row.user_id ? { ownerUserId: row.user_id } : {}),
    };
}

export async function readSubscription(tx: BusinessTransaction, id: string) {
  const row = (
    await tx.query(
      `SELECT id,state,plan_version_id AS "planVersionId",starts_on::text AS "startsOn",terms_snapshot AS terms
      FROM op.subscriptions WHERE business_id=$1 AND id=$2`,
      [tx.businessId, id],
    )
  ).rows[0];
  if (!row) return forbidden();
  return row;
}
