import type {
  BusinessAuthority,
  BusinessCommandAccess,
} from "../platform/business-access.js";
import type { BusinessTransaction } from "../platform/business-transaction.js";
import { allocatePlatformId } from "../platform/id-allocator.js";
import { isPlatformId } from "../platform/platform-id.js";
import {
  withPostgresTransaction,
  type PostgresPool,
} from "../platform/postgres-transaction.js";
import {
  auditDirectory,
  DirectoryRejected,
  runDirectoryCommand,
} from "./directory-command.js";

export const representativeGrantPermission = "directory.representatives.manage";
const ownerRule: BusinessCommandAccess = {
  permission: representativeGrantPermission,
  allowedCallers: ["operator"],
};
const defaultDurationSeconds = 86_400;
const scopeNames = [
  "configuration.read",
  "configuration.edit-draft",
  "configuration.preview",
  "configuration.publish",
] as const;
export type RepresentativeScope = (typeof scopeNames)[number];

export async function currentRepresentativeScopes(tx: BusinessTransaction) {
  const grant = (
    await tx.query<{ id: string; scopes: RepresentativeScope[] }>(
      `SELECT id,scopes FROM op.representative_grants
     WHERE business_id=$1 AND representative_user_id=$2
       AND revoked_at IS NULL AND expires_at>clock_timestamp()`,
      [tx.businessId, tx.actorId],
    )
  ).rows[0];
  return grant;
}

function scopeList(value: unknown): RepresentativeScope[] {
  if (
    !Array.isArray(value) ||
    value.length === 0 ||
    value.length > scopeNames.length
  )
    throw new DirectoryRejected();
  const allowed: RepresentativeScope[] = [];
  for (const scope of value) {
    const match = scopeNames.find((candidate) => candidate === scope);
    if (!match) throw new DirectoryRejected();
    allowed.push(match);
  }
  return [...new Set(allowed)].sort();
}

function duration(value: unknown): number {
  if (value === undefined) return defaultDurationSeconds;
  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    value < 1 ||
    value > 2_147_483_647
  )
    throw new DirectoryRejected();
  return value;
}

async function currentOwner(tx: BusinessTransaction): Promise<void> {
  const owner = await tx.query(
    "SELECT user_id FROM op.business_owners WHERE business_id = $1 AND user_id = $2 AND revoked_at IS NULL",
    [tx.businessId, tx.actorId],
  );
  if (owner.rowCount !== 1) throw new DirectoryRejected();
}

export class RepresentativeGrants {
  constructor(
    private readonly managementPool: PostgresPool,
    private readonly accessPool: PostgresPool,
    private readonly isActiveRepresentative: (
      userId: string,
    ) => Promise<boolean>,
  ) {}

  async issue(
    authority: BusinessAuthority,
    businessId: unknown,
    key: unknown,
    target: unknown,
    scopes: unknown,
    requestedDuration?: unknown,
  ) {
    if (!isPlatformId(target) || target === authority.actorId)
      throw new DirectoryRejected();
    const allowed = scopeList(scopes);
    const seconds = duration(requestedDuration);
    return runDirectoryCommand(
      this.managementPool,
      authority,
      businessId,
      ownerRule,
      "representative.issue",
      key,
      [target, allowed, seconds],
      async (tx) => {
        if (!(await this.isActiveRepresentative(target)))
          throw new DirectoryRejected();
        const existing = await tx.query(
          "SELECT id FROM op.representative_grants WHERE business_id = $1 AND representative_user_id = $2 AND revoked_at IS NULL",
          [tx.businessId, target],
        );
        if (existing.rowCount) throw new DirectoryRejected();
        const id = await allocatePlatformId(tx);
        const created = await tx.query<{ expiry: string }>(
          `INSERT INTO op.representative_grants
         (id,business_id,representative_user_id,granted_by,scopes,expires_at)
         VALUES ($1,$2,$3,$4,$5::text[],clock_timestamp() + make_interval(secs => $6))
         RETURNING expires_at::text AS expiry`,
          [id, tx.businessId, target, tx.actorId, allowed, seconds],
        );
        await auditDirectory(tx, "representative_granted", id);
        return {
          id,
          expiresAt: new Date(created.rows[0]!.expiry).toISOString(),
        };
      },
      currentOwner,
    );
  }

  async renew(
    authority: BusinessAuthority,
    businessId: unknown,
    key: unknown,
    grantId: unknown,
    requestedDuration?: unknown,
  ) {
    if (!isPlatformId(grantId)) throw new DirectoryRejected();
    const seconds = duration(requestedDuration);
    return runDirectoryCommand(
      this.managementPool,
      authority,
      businessId,
      ownerRule,
      "representative.renew",
      key,
      [grantId, seconds],
      async (tx) => {
        const existing = (
          await tx.query<{
            representative_user_id: string;
            expired: boolean;
            expiry_noted_at: Date | null;
          }>(
            `SELECT representative_user_id, expires_at <= clock_timestamp() AS expired, expiry_noted_at
         FROM op.representative_grants WHERE business_id = $1 AND id = $2 AND revoked_at IS NULL`,
            [tx.businessId, grantId],
          )
        ).rows[0];
        if (
          !existing ||
          !(await this.isActiveRepresentative(existing.representative_user_id))
        )
          throw new DirectoryRejected();
        if (existing.expired && !existing.expiry_noted_at)
          await auditDirectory(tx, "representative_expired", grantId);
        const updated = await tx.query<{ expiry: string }>(
          `UPDATE op.representative_grants SET expires_at = clock_timestamp() + make_interval(secs => $3), expiry_noted_at = NULL
         WHERE business_id = $1 AND id = $2 RETURNING expires_at::text AS expiry`,
          [tx.businessId, grantId, seconds],
        );
        await auditDirectory(tx, "representative_renewed", grantId);
        return {
          id: grantId,
          expiresAt: new Date(updated.rows[0]!.expiry).toISOString(),
        };
      },
      currentOwner,
    );
  }

  async revoke(
    authority: BusinessAuthority,
    businessId: unknown,
    key: unknown,
    grantId: unknown,
  ) {
    if (!isPlatformId(grantId)) throw new DirectoryRejected();
    return runDirectoryCommand(
      this.managementPool,
      authority,
      businessId,
      ownerRule,
      "representative.revoke",
      key,
      [grantId],
      async (tx) => {
        const revoked = await tx.query(
          "UPDATE op.representative_grants SET revoked_at = clock_timestamp() WHERE business_id = $1 AND id = $2 AND revoked_at IS NULL",
          [tx.businessId, grantId],
        );
        if (revoked.rowCount !== 1) throw new DirectoryRejected();
        await auditDirectory(tx, "representative_revoked", grantId);
        return { id: grantId };
      },
      currentOwner,
    );
  }

  async recordExpired(
    authority: BusinessAuthority,
    businessId: unknown,
    key: unknown,
    grantId: unknown,
  ) {
    if (!isPlatformId(grantId)) throw new DirectoryRejected();
    return runDirectoryCommand(
      this.managementPool,
      authority,
      businessId,
      ownerRule,
      "representative.expire",
      key,
      [grantId],
      async (tx) => {
        const updated = await tx.query(
          `UPDATE op.representative_grants SET expiry_noted_at = clock_timestamp()
         WHERE business_id = $1 AND id = $2 AND revoked_at IS NULL AND expiry_noted_at IS NULL
           AND expires_at <= clock_timestamp()`,
          [tx.businessId, grantId],
        );
        if (updated.rowCount)
          await auditDirectory(tx, "representative_expired", grantId);
        return { recorded: updated.rowCount === 1 };
      },
      currentOwner,
    );
  }

  async authorizeConfiguration(
    representativeUserId: unknown,
    businessId: unknown,
    requestedScope: unknown,
  ): Promise<{ grantId: string }> {
    if (
      !isPlatformId(representativeUserId) ||
      !isPlatformId(businessId) ||
      !(await this.isActiveRepresentative(representativeUserId))
    ) {
      throw new DirectoryRejected();
    }
    const scope = scopeList([requestedScope])[0];
    return withPostgresTransaction(this.accessPool, async (tx) => {
      await tx.query(
        "SELECT set_config('dailio.business_id', $1, true), set_config('dailio.actor_id', $2, true)",
        [businessId, representativeUserId],
      );
      const grant = (
        await tx.query<{ id: string }>(
          `SELECT id FROM op.representative_grants
         WHERE business_id = $1 AND representative_user_id = $2 AND $3 = ANY(scopes)
           AND revoked_at IS NULL AND expires_at > clock_timestamp()`,
          [businessId, representativeUserId, scope],
        )
      ).rows[0];
      if (!grant) throw new DirectoryRejected();
      return { grantId: grant.id };
    });
  }
}
