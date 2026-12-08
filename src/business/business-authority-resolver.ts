import type { BusinessTransaction } from "../platform/business-transaction.js";
import { isPlatformId } from "../platform/platform-id.js";
import {
  withPostgresTransaction,
  type PostgresPool,
} from "../platform/postgres-transaction.js";
import type { CommandCaller } from "../platform/business-access.js";
import {
  checkPolicyRules,
  type PolicyRule,
  type PolicyFacts,
} from "./structured-policy.js";

// Produced by the authentication context and command catalog, never by an incoming DTO.
export interface VerifiedBusinessPrincipal {
  readonly userId: string;
  readonly caller: CommandCaller;
  readonly active: boolean;
}

export interface BusinessOperation {
  readonly permission: string;
  readonly resourceKind: string;
  readonly requiresRecord: boolean;
  readonly allowedCallers: readonly CommandCaller[];
}

export interface AuthorizedRecordFacts {
  readonly businessId: string;
  readonly resourceId: string;
  readonly ownerUserId?: string;
  readonly assignedUserIds?: readonly string[];
  readonly status?: string;
  readonly minorUnits?: bigint;
}

type Decision =
  | { readonly allowed: true; readonly policyVersion: string | null }
  | { readonly allowed: false; readonly code: "forbidden" };

const denied: Decision = { allowed: false, code: "forbidden" };
export type ReadOnlyQueries = Pick<BusinessTransaction, "query">;

export class BusinessAuthorityResolver {
  constructor(private readonly pool: PostgresPool) {}

  async evaluate(
    principal: VerifiedBusinessPrincipal,
    businessId: unknown,
    operation: BusinessOperation,
    target: { resourceId?: string; field?: string } = {},
    loadRecord?: (
      sql: ReadOnlyQueries,
      businessId: string,
      resourceId: string,
    ) => Promise<AuthorizedRecordFacts | undefined>,
  ): Promise<Decision> {
    if (
      principal.active !== true ||
      !isPlatformId(principal.userId) ||
      !isPlatformId(businessId)
    )
      return denied;
    return withPostgresTransaction(this.pool, async (tx) => {
      await tx.query(
        "SELECT set_config('dailio.business_id', $1, true), set_config('dailio.actor_id', $2, true)",
        [businessId, principal.userId],
      );
      return this.evaluateScoped(
        tx,
        principal,
        businessId,
        operation,
        target,
        loadRecord,
      );
    });
  }

  // The caller must already be inside the transaction for this verified Business/actor.
  async evaluateScoped(
    tx: ReadOnlyQueries,
    principal: VerifiedBusinessPrincipal,
    businessId: string,
    operation: BusinessOperation,
    target: { resourceId?: string; field?: string } = {},
    loadRecord?: (
      sql: ReadOnlyQueries,
      businessId: string,
      resourceId: string,
    ) => Promise<AuthorizedRecordFacts | undefined>,
    captureBasis?: (basis: Partial<PolicyFacts>) => void,
  ): Promise<Decision> {
    if (
      principal.active !== true ||
      !isPlatformId(principal.userId) ||
      !isPlatformId(businessId) ||
      !operation.allowedCallers.includes(principal.caller) ||
      !/^[a-z][a-z0-9.-]{1,119}$/.test(operation.permission) ||
      /^(platform|internal)\./.test(operation.permission) ||
      (operation.requiresRecord && target.resourceId === undefined) ||
      (target.field !== undefined &&
        (!target.field || target.resourceId === undefined)) ||
      (target.resourceId !== undefined &&
        (!isPlatformId(target.resourceId) || !loadRecord))
    )
      return denied;

    const business = (
      await tx.query<{ timezone: string; now: Date }>(
        "SELECT timezone, clock_timestamp() AS now FROM op.businesses WHERE id = $1 AND status <> 'archived'",
        [businessId],
      )
    ).rows[0];
    if (!business) return denied;
    const owner = await tx.query(
      "SELECT user_id FROM op.business_owners WHERE business_id = $1 AND user_id = $2 AND revoked_at IS NULL",
      [businessId, principal.userId],
    );

    const person = (
      await tx.query<{ id: string; blocked_at: Date | null }>(
        "SELECT id, blocked_at FROM op.business_people WHERE business_id = $1 AND user_id = $2 AND archived_at IS NULL",
        [businessId, principal.userId],
      )
    ).rows[0];
    if (person?.blocked_at) return denied;

    const fields = target.field === undefined ? [""] : ["", target.field];
    let facts: PolicyFacts = {};
    if (owner.rowCount !== 1) {
      if (!person) return denied;
      const capacities = (
        await tx.query<{ capacity: string }>(
          "SELECT capacity FROM op.person_capacities WHERE business_id = $1 AND entity_id = $2 AND active",
          [businessId, person.id],
        )
      ).rows.map((row) => row.capacity);
      if (!capacities.includes("staff")) return denied;
      const teams = (
        await tx.query<{ team_id: string }>(
          "SELECT team_id FROM op.business_team_members WHERE business_id = $1 AND person_id = $2",
          [businessId, person.id],
        )
      ).rows.map((row) => row.team_id);
      const permissions = (
        await tx.query<{ field_name: string }>(
          `WITH eligible_roles AS (
             SELECT role_id FROM op.staff_role_assignments
              WHERE business_id = $1 AND person_id = $2 AND revoked_at IS NULL
             UNION
             SELECT role_id FROM op.team_role_assignments
              WHERE business_id = $1 AND team_id = ANY($3::text[]) AND revoked_at IS NULL
           )
           SELECT DISTINCT permit.field_name FROM eligible_roles
           JOIN op.staff_roles AS role ON role.business_id = $1 AND role.id = eligible_roles.role_id AND role.archived_at IS NULL
           JOIN op.staff_role_permissions AS permit ON permit.business_id = role.business_id AND permit.role_id = role.id
           WHERE permit.permission = $4 AND permit.resource_kind = $5 AND permit.field_name = ANY($6::text[])`,
          [
            businessId,
            person.id,
            teams,
            operation.permission,
            operation.resourceKind,
            fields,
          ],
        )
      ).rows.map((row) => row.field_name);
      if (fields.some((field) => !permissions.includes(field))) return denied;
      facts = {
        actorTeams: teams,
        actorCapacities: capacities,
        ...localFacts(business.timezone, business.now),
      };
    }

    const actorBasis = facts;
    if (target.resourceId !== undefined && loadRecord) {
      const record = await loadRecord(tx, businessId, target.resourceId);
      if (
        !record ||
        record.businessId !== businessId ||
        record.resourceId !== target.resourceId
      )
        return denied;
      facts = {
        ...facts,
        ...(record.ownerUserId !== undefined
          ? { resourceOwnedByActor: record.ownerUserId === principal.userId }
          : {}),
        ...(record.assignedUserIds !== undefined
          ? {
              resourceAssignedToActor: record.assignedUserIds.includes(
                principal.userId,
              ),
            }
          : {}),
        ...(record.status !== undefined
          ? { resourceStatus: record.status }
          : {}),
        ...(record.minorUnits !== undefined
          ? { resourceMinorUnits: record.minorUnits }
          : {}),
      };
    }
    if (owner.rowCount === 1) {
      captureBasis?.({});
      return { allowed: true, policyVersion: null };
    }

    const version = (
      await tx.query<{ id: string }>(
        "SELECT id FROM op.authorization_versions WHERE business_id = $1 AND published_at IS NOT NULL AND superseded_at IS NULL",
        [businessId],
      )
    ).rows[0];
    if (!version) {
      captureBasis?.(actorBasis);
      return { allowed: true, policyVersion: null };
    }
    for (const field of fields) {
      const rules = (
        await tx.query<PolicyRule>(
          `SELECT effect, condition FROM op.authorization_rules
           WHERE business_id = $1 AND version_id = $2 AND permission = $3 AND resource_kind = $4 AND field_name = $5
           LIMIT 129`,
          [
            businessId,
            version.id,
            operation.permission,
            operation.resourceKind,
            field,
          ],
        )
      ).rows;
      if (rules.length > 128 || checkPolicyRules(rules, facts) !== "allowed")
        return denied;
    }
    captureBasis?.(actorBasis);
    return { allowed: true, policyVersion: version.id };
  }
}

function localFacts(timezone: string, now: Date): Partial<PolicyFacts> {
  try {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: timezone,
      weekday: "short",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(now);
    const day = parts.find((part) => part.type === "weekday")?.value ?? "";
    const index = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(
      day,
    );
    const hour = parts.find((part) => part.type === "hour")?.value;
    const minute = parts.find((part) => part.type === "minute")?.value;
    if (index < 0 || hour === undefined || minute === undefined) return {};
    return {
      localWeekday: index + 1,
      localMinute: Number(hour) * 60 + Number(minute),
    };
  } catch {
    return {};
  }
}
