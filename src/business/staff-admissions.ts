import { createHmac } from "node:crypto";
import type {
  BusinessAuthority,
  BusinessCommandAccess,
} from "../platform/business-access.js";
import type { BusinessTransaction } from "../platform/business-transaction.js";
import { allocatePlatformId } from "../platform/id-allocator.js";
import { isPlatformId } from "../platform/platform-id.js";
import type { PostgresPool } from "../platform/postgres-transaction.js";
import {
  auditDirectory,
  directoryDigest,
  DirectoryRejected,
  runDirectoryCommand,
} from "./directory-command.js";
import {
  normalizeDirectoryEmail,
  requireDirectoryPerson,
} from "./directory.js";

export const staffPermissions = {
  manage: "directory.staff.admit",
  self: "directory.staff.request-self",
  accept: "directory.staff.accept-self",
} as const;

interface StaffApprover extends BusinessAuthority {
  // Computed from current staff role delegation rules, never from the request.
  readonly delegableRoleIds: ReadonlySet<string>;
}

const manage: BusinessCommandAccess = {
  permission: staffPermissions.manage,
  allowedCallers: ["operator"],
};
const approvedSelfCallers = ["operator", "customer-qr"] as const;

function identifier(input: unknown): string {
  if (!isPlatformId(input)) throw new DirectoryRejected();
  return input;
}

function approvedRoles(authority: StaffApprover, requested: unknown): string[] {
  if (
    !Array.isArray(requested) ||
    requested.length === 0 ||
    requested.length > 50
  )
    throw new DirectoryRejected();
  const result = [...new Set(requested.map(identifier))].sort();
  if (result.some((id) => !authority.delegableRoleIds.has(id)))
    throw new DirectoryRejected();
  return result;
}

async function requireActiveRoles(
  tx: BusinessTransaction,
  roleIds: string[],
): Promise<void> {
  const roles = await tx.query(
    "SELECT id FROM op.staff_roles WHERE business_id = $1 AND id = ANY($2::text[]) AND archived_at IS NULL",
    [tx.businessId, roleIds],
  );
  if (roles.rowCount !== roleIds.length) throw new DirectoryRejected();
}

async function activateStaff(
  tx: BusinessTransaction,
  personId: string,
  roles: string[],
): Promise<void> {
  await requireActiveRoles(tx, roles);
  const current = (
    await tx.query<{ id: string; active: boolean }>(
      "SELECT id, active FROM op.person_capacities WHERE business_id = $1 AND entity_id = $2 AND capacity = 'staff'",
      [tx.businessId, personId],
    )
  ).rows[0];
  if (current?.active) throw new DirectoryRejected();
  if (current) {
    await tx.query(
      "UPDATE op.person_capacities SET active = true WHERE business_id = $1 AND id = $2",
      [tx.businessId, current.id],
    );
  } else {
    await tx.query(
      "INSERT INTO op.person_capacities (id,business_id,entity_id,capacity,active) VALUES ($1,$2,$3,'staff',true)",
      [await allocatePlatformId(tx), tx.businessId, personId],
    );
  }
  await tx.query(
    "UPDATE op.staff_role_assignments SET revoked_at = clock_timestamp() WHERE business_id = $1 AND person_id = $2 AND revoked_at IS NULL",
    [tx.businessId, personId],
  );
  for (const roleId of roles) {
    await tx.query(
      `INSERT INTO op.staff_role_assignments (id,business_id,person_id,role_id) VALUES ($1,$2,$3,$4)`,
      [await allocatePlatformId(tx), tx.businessId, personId, roleId],
    );
  }
}

export class StaffAdmissions {
  private readonly inviteKey: Buffer;
  constructor(
    private readonly pool: PostgresPool,
    inviteKey: Buffer,
    private readonly inviteTtlSeconds: number,
  ) {
    if (
      inviteKey.length < 32 ||
      !Number.isSafeInteger(inviteTtlSeconds) ||
      inviteTtlSeconds <= 0
    ) {
      throw new TypeError("Staff invitation settings are invalid");
    }
    this.inviteKey = Buffer.from(inviteKey);
  }

  async invite(
    authority: StaffApprover,
    businessId: unknown,
    key: unknown,
    input: {
      personId: unknown;
      intendedEmail: unknown;
      roleIds: unknown;
    },
  ) {
    const personId = identifier(input.personId);
    const email = normalizeDirectoryEmail(input.intendedEmail);
    const roles = approvedRoles(authority, input.roleIds);
    if (typeof key !== "string") throw new DirectoryRejected();
    const token = createHmac("sha256", this.inviteKey)
      .update(
        JSON.stringify([
          "op:staff-invite",
          authority.businessId,
          authority.actorId,
          key,
        ]),
      )
      .digest("base64url");
    const issued = await runDirectoryCommand(
      this.pool,
      authority,
      businessId,
      manage,
      "staff.invite",
      key,
      [personId, email, roles],
      async (tx) => {
        await requireDirectoryPerson(tx, personId);
        const id = await allocatePlatformId(tx);
        await tx.query(
          `INSERT INTO op.staff_admissions
         (id, business_id, person_id, kind, state, token_digest, intended_email, role_ids, expires_at)
         VALUES ($1,$2,$3,'invite','pending',$4,$5,$6::text[],clock_timestamp() + make_interval(secs => $7))`,
          [
            id,
            tx.businessId,
            personId,
            directoryDigest(token),
            email,
            roles,
            this.inviteTtlSeconds,
          ],
        );
        await auditDirectory(tx, "staff_invited", id);
        return { id };
      },
      (tx) => requireActiveRoles(tx, roles),
    );
    // The token is never saved to the replay table or the audit stream.
    return { id: issued.id, token };
  }

  async acceptInvite(
    authority: BusinessAuthority,
    businessId: unknown,
    key: unknown,
    token: unknown,
    verifiedEmail: unknown,
  ) {
    const email = normalizeDirectoryEmail(verifiedEmail);
    if (
      typeof token !== "string" ||
      token.length !== 43 ||
      !/^[a-zA-Z0-9_-]+$/.test(token)
    )
      throw new DirectoryRejected();
    const tokenDigest = directoryDigest(token);
    return runDirectoryCommand(
      this.pool,
      authority,
      businessId,
      {
        permission: staffPermissions.accept,
        allowedCallers: approvedSelfCallers,
      },
      "staff.accept-invite",
      key,
      [tokenDigest, email],
      async (tx) => {
        const invite = (
          await tx.query<{ id: string; person_id: string; role_ids: string[] }>(
            `SELECT id, person_id, role_ids FROM op.staff_admissions
           WHERE business_id = $1 AND token_digest = $2 AND intended_email = $3
             AND kind = 'invite' AND state = 'pending' AND expires_at > clock_timestamp()`,
            [tx.businessId, tokenDigest, email],
          )
        ).rows[0];
        if (!invite) throw new DirectoryRejected();
        const person = await requireDirectoryPerson(tx, invite.person_id);
        if (person.user_id !== null && person.user_id !== tx.actorId)
          throw new DirectoryRejected();
        if (person.user_id === null) {
          const candidates = (
            await tx.query<{ id: string }>(
              `SELECT id FROM op.business_people
             WHERE business_id = $1 AND (user_id = $2 OR (archived_at IS NULL AND intended_email = $3))
             ORDER BY id LIMIT 2`,
              [tx.businessId, tx.actorId, email],
            )
          ).rows;
          if (candidates.length !== 1 || candidates[0]?.id !== person.id)
            throw new DirectoryRejected();
          await tx.query(
            "UPDATE op.business_people SET user_id = $3 WHERE business_id = $1 AND id = $2 AND user_id IS NULL",
            [tx.businessId, person.id, tx.actorId],
          );
          await auditDirectory(tx, "person_linked", person.id);
        }
        await activateStaff(tx, invite.person_id, invite.role_ids);
        await tx.query(
          "UPDATE op.staff_admissions SET state = 'accepted', decided_at = clock_timestamp() WHERE business_id = $1 AND id = $2",
          [tx.businessId, invite.id],
        );
        await auditDirectory(tx, "staff_invite_accepted", invite.id);
        return { id: invite.id };
      },
    );
  }

  async revokeInvite(
    authority: BusinessAuthority,
    businessId: unknown,
    key: unknown,
    invitation: unknown,
  ) {
    const id = identifier(invitation);
    return runDirectoryCommand(
      this.pool,
      authority,
      businessId,
      manage,
      "staff.revoke-invite",
      key,
      [id],
      async (tx) => {
        const changed = await tx.query(
          `UPDATE op.staff_admissions SET state = 'revoked', decided_at = clock_timestamp()
         WHERE business_id = $1 AND id = $2 AND kind = 'invite' AND state = 'pending'`,
          [tx.businessId, id],
        );
        if (changed.rowCount !== 1) throw new DirectoryRejected();
        await auditDirectory(tx, "staff_invite_revoked", id);
        return { id };
      },
    );
  }

  async requestAccess(
    authority: BusinessAuthority,
    businessId: unknown,
    key: unknown,
    selectedPerson: unknown,
  ) {
    const personId = identifier(selectedPerson);
    return runDirectoryCommand(
      this.pool,
      authority,
      businessId,
      {
        permission: staffPermissions.self,
        allowedCallers: approvedSelfCallers,
      },
      "staff.request",
      key,
      [personId],
      async (tx) => {
        const person = await requireDirectoryPerson(tx, personId);
        if (person.user_id !== tx.actorId) throw new DirectoryRejected();
        const pending = (
          await tx.query<{ id: string }>(
            "SELECT id FROM op.staff_admissions WHERE business_id = $1 AND person_id = $2 AND kind = 'request' AND state = 'pending'",
            [tx.businessId, personId],
          )
        ).rows[0];
        if (pending) return pending;
        const id = await allocatePlatformId(tx);
        await tx.query(
          "INSERT INTO op.staff_admissions (id,business_id,person_id,kind,state) VALUES ($1,$2,$3,'request','pending')",
          [id, tx.businessId, personId],
        );
        await auditDirectory(tx, "staff_access_requested", id);
        return { id };
      },
    );
  }

  async approveRequest(
    authority: StaffApprover,
    businessId: unknown,
    key: unknown,
    request: unknown,
    requestedRoles: unknown,
  ) {
    const id = identifier(request);
    const roles = approvedRoles(authority, requestedRoles);
    return runDirectoryCommand(
      this.pool,
      authority,
      businessId,
      manage,
      "staff.approve-request",
      key,
      [id, roles],
      async (tx) => {
        const record = (
          await tx.query<{ person_id: string }>(
            "SELECT person_id FROM op.staff_admissions WHERE business_id = $1 AND id = $2 AND kind = 'request' AND state = 'pending'",
            [tx.businessId, id],
          )
        ).rows[0];
        if (!record) throw new DirectoryRejected();
        const person = await requireDirectoryPerson(tx, record.person_id);
        if (!person.user_id) throw new DirectoryRejected();
        await activateStaff(tx, record.person_id, roles);
        await tx.query(
          "UPDATE op.staff_admissions SET state = 'accepted', role_ids = $3::text[], decided_at = clock_timestamp() WHERE business_id = $1 AND id = $2",
          [tx.businessId, id, roles],
        );
        await auditDirectory(tx, "staff_access_approved", id);
        return { id };
      },
      (tx) => requireActiveRoles(tx, roles),
    );
  }
}
