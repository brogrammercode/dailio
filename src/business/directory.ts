import {
  BusinessAccess,
  type BusinessAuthority,
  type BusinessCommandAccess,
} from "../platform/business-access.js";
import {
  withBusinessTransaction,
  type BusinessTransaction,
} from "../platform/business-transaction.js";
import { allocatePlatformId } from "../platform/id-allocator.js";
import { isPlatformId } from "../platform/platform-id.js";
import type { PostgresPool } from "../platform/postgres-transaction.js";
import {
  auditDirectory,
  DirectoryRejected,
  runDirectoryCommand,
} from "./directory-command.js";

export const directoryPermissions = {
  manage: "directory.records.manage",
  associateSelf: "directory.identity.associate-self",
  manageContacts: "directory.contacts.manage",
  delegateContacts: "directory.contacts.delegate",
  acceptContact: "directory.contacts.accept-self",
  represent: "directory.company.represent",
} as const;

const operator: BusinessCommandAccess = {
  permission: directoryPermissions.manage,
  allowedCallers: ["operator"],
};
const scopedSelfCallers = ["operator", "customer-qr"] as const;
const contactPermissions = [
  "company.history.read",
  "company.action.submit",
  "company.contacts.delegate",
] as const;
type ContactPermission = (typeof contactPermissions)[number];

type PersonMatch =
  | { status: "linked"; personId: string }
  | { status: "no-match" | "review-required" };

function formatName(value: unknown): string {
  if (typeof value !== "string" || !value.trim() || value.trim().length > 200)
    throw new DirectoryRejected();
  return value.trim();
}

export function normalizeDirectoryEmail(value: unknown): string {
  const email = typeof value === "string" ? value.trim().toLowerCase() : "";
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    throw new DirectoryRejected();
  return email;
}

// The customer channel supplies a proof from the verified browser session.
// Prefer a stable existing link. An email can create a link only when unique.
export async function associateDirectoryPerson(
  tx: BusinessTransaction,
  identity: { email: string } | { emailProof?: string; targetId?: string },
): Promise<PersonMatch> {
  await tx.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [
    "op:directory:" + tx.businessId,
  ]);
  const qr = !("email" in identity);
  const email = qr ? (identity.emailProof ?? null) : identity.email;
  const candidates = (
    await tx.query<{
      id: string;
      user_id: string | null;
      blocked_at: Date | null;
    }>(
      `SELECT id,user_id,blocked_at FROM op.business_people
       WHERE business_id=$1 AND archived_at IS NULL AND (user_id=$3 OR
         (CASE WHEN $4::boolean THEN encode(sha256(convert_to(intended_email,'UTF8')),'hex') ELSE intended_email END)=$2)
       ORDER BY CASE WHEN $4::boolean AND user_id=$3 THEN 0 ELSE 1 END,id LIMIT 2`,
      [tx.businessId, email, tx.actorId, qr],
    )
  ).rows;
  const linked = qr
    ? candidates.find((row) => row.user_id === tx.actorId)
    : undefined;
  const candidate = linked ?? candidates[0];
  if (!candidate) return { status: "no-match" };
  if (qr && identity.targetId && candidate.id !== identity.targetId)
    return { status: "no-match" };
  if (
    (!linked && candidates.length !== 1) ||
    candidate.blocked_at ||
    (candidate.user_id && candidate.user_id !== tx.actorId)
  )
    return { status: "review-required" };
  if (qr) {
    const capacity = await tx.query(
      "SELECT 1 FROM op.person_capacities WHERE business_id=$1 AND entity_id=$2 AND capacity='customer' AND active",
      [tx.businessId, candidate.id],
    );
    if (capacity.rowCount !== 1) return { status: "no-match" };
  }
  if (candidate.user_id === null) {
    const changed = await tx.query(
      "UPDATE op.business_people SET user_id=$3 WHERE business_id=$1 AND id=$2 AND user_id IS NULL",
      [tx.businessId, candidate.id, tx.actorId],
    );
    if (changed.rowCount !== 1) return { status: "review-required" };
    await auditDirectory(tx, "person_linked", candidate.id);
  }
  return { status: "linked", personId: candidate.id };
}

function requireId(value: unknown): string {
  if (!isPlatformId(value)) throw new DirectoryRejected();
  return value;
}

function contactScope(input: unknown): ContactPermission[] {
  if (
    !Array.isArray(input) ||
    input.length === 0 ||
    input.length > contactPermissions.length
  )
    throw new DirectoryRejected();
  const values: ContactPermission[] = [];
  for (const value of input) {
    if (!contactPermissions.some((permission) => permission === value))
      throw new DirectoryRejected();
    values.push(value as ContactPermission);
  }
  return [...new Set(values)].sort();
}

export async function requireDirectoryPerson(
  tx: BusinessTransaction,
  id: string,
) {
  const person = (
    await tx.query<{ id: string; user_id: string | null }>(
      `SELECT id, user_id FROM op.business_people
     WHERE business_id = $1 AND id = $2 AND archived_at IS NULL AND blocked_at IS NULL`,
      [tx.businessId, id],
    )
  ).rows[0];
  if (!person) throw new DirectoryRejected();
  return person;
}

async function requireCompany(
  tx: BusinessTransaction,
  id: string,
): Promise<void> {
  const existing = await tx.query(
    "SELECT id FROM op.business_companies WHERE business_id = $1 AND id = $2 AND archived_at IS NULL",
    [tx.businessId, id],
  );
  if (existing.rowCount !== 1) throw new DirectoryRejected();
}

export class BusinessDirectory {
  constructor(private readonly pool: PostgresPool) {}

  async createPerson(
    authority: BusinessAuthority,
    businessId: unknown,
    key: unknown,
    input: { name: unknown; intendedEmail?: unknown },
  ) {
    const name = formatName(input.name);
    const email =
      input.intendedEmail === undefined
        ? null
        : normalizeDirectoryEmail(input.intendedEmail);
    return runDirectoryCommand(
      this.pool,
      authority,
      businessId,
      operator,
      "directory.create-person",
      key,
      [name, email],
      async (tx) => {
        const id = await allocatePlatformId(tx);
        await tx.query(
          "INSERT INTO op.business_people (id, business_id, name, intended_email) VALUES ($1, $2, $3, $4)",
          [id, tx.businessId, name, email],
        );
        await auditDirectory(tx, "person_created", id);
        return { id };
      },
    );
  }

  async associateVerifiedPerson(
    authority: BusinessAuthority,
    businessId: unknown,
    verifiedEmail: unknown,
  ): Promise<PersonMatch> {
    // A verified sign-in/continuation supplies this email. It is never read from a profile edit.
    const access = BusinessAccess.authorize(authority, businessId, {
      permission: directoryPermissions.associateSelf,
      allowedCallers: scopedSelfCallers,
    });
    const email = normalizeDirectoryEmail(verifiedEmail);
    return withBusinessTransaction(this.pool, access, (tx) =>
      associateDirectoryPerson(tx, { email }),
    );
  }

  async createCompany(
    authority: BusinessAuthority,
    businessId: unknown,
    key: unknown,
    requestedName: unknown,
  ) {
    const name = formatName(requestedName);
    return runDirectoryCommand(
      this.pool,
      authority,
      businessId,
      operator,
      "directory.create-company",
      key,
      [name],
      async (tx) => {
        const id = await allocatePlatformId(tx);
        await tx.query(
          "INSERT INTO op.business_companies (id, business_id, name) VALUES ($1, $2, $3)",
          [id, tx.businessId, name],
        );
        await auditDirectory(tx, "company_created", id);
        return { id };
      },
    );
  }

  async createTeam(
    authority: BusinessAuthority,
    businessId: unknown,
    key: unknown,
    requestedName: unknown,
  ) {
    const name = formatName(requestedName);
    return runDirectoryCommand(
      this.pool,
      authority,
      businessId,
      operator,
      "directory.create-team",
      key,
      [name],
      async (tx) => {
        const id = await allocatePlatformId(tx);
        await tx.query(
          "INSERT INTO op.business_teams (id, business_id, name) VALUES ($1, $2, $3)",
          [id, tx.businessId, name],
        );
        await auditDirectory(tx, "team_created", id);
        return { id };
      },
    );
  }

  async addTeamMember(
    authority: BusinessAuthority,
    businessId: unknown,
    key: unknown,
    team: unknown,
    person: unknown,
  ) {
    const teamId = requireId(team);
    const personId = requireId(person);
    return runDirectoryCommand(
      this.pool,
      authority,
      businessId,
      operator,
      "directory.add-team-member",
      key,
      [teamId, personId],
      async (tx) => {
        await requireDirectoryPerson(tx, personId);
        const staff = await tx.query(
          "SELECT id FROM op.person_capacities WHERE business_id = $1 AND entity_id = $2 AND capacity = 'staff' AND active",
          [tx.businessId, personId],
        );
        if (staff.rowCount !== 1) throw new DirectoryRejected();
        const team = await tx.query(
          "SELECT id FROM op.business_teams WHERE business_id = $1 AND id = $2",
          [tx.businessId, teamId],
        );
        if (team.rowCount !== 1) throw new DirectoryRejected();
        const previous = (
          await tx.query<{ id: string }>(
            "SELECT id FROM op.business_team_members WHERE business_id = $1 AND team_id = $2 AND person_id = $3",
            [tx.businessId, teamId, personId],
          )
        ).rows[0];
        if (previous) return { id: previous.id };
        const id = await allocatePlatformId(tx);
        await tx.query(
          "INSERT INTO op.business_team_members (id, business_id, team_id, person_id) VALUES ($1, $2, $3, $4)",
          [id, tx.businessId, teamId, personId],
        );
        await auditDirectory(tx, "team_member_added", id);
        return { id };
      },
    );
  }

  async setCapacity(
    authority: BusinessAuthority,
    businessId: unknown,
    key: unknown,
    input: {
      entity: "person" | "company";
      id: unknown;
      capacity: unknown;
      active: unknown;
    },
  ) {
    const id = requireId(input.id);
    const { entity, capacity, active } = input;
    if (
      (entity !== "person" && entity !== "company") ||
      (capacity !== "customer" && capacity !== "supplier") ||
      typeof active !== "boolean"
    )
      throw new DirectoryRejected();
    const table =
      entity === "person" ? "op.person_capacities" : "op.company_capacities";
    return runDirectoryCommand(
      this.pool,
      authority,
      businessId,
      operator,
      "directory.set-capacity",
      key,
      [entity, id, capacity, active],
      async (tx) => {
        if (entity === "person") await requireDirectoryPerson(tx, id);
        else await requireCompany(tx, id);
        const current = (
          await tx.query<{ id: string; active: boolean }>(
            `SELECT id, active FROM ${table} WHERE business_id = $1 AND entity_id = $2 AND capacity = $3`,
            [tx.businessId, id, capacity],
          )
        ).rows[0];
        if (!current && !active) throw new DirectoryRejected();
        if (current?.active === active) return { id: current.id, active };
        const capacityId = current?.id ?? (await allocatePlatformId(tx));
        if (current) {
          await tx.query(
            `UPDATE ${table} SET active = $3 WHERE business_id = $1 AND id = $2`,
            [tx.businessId, capacityId, active],
          );
        } else {
          await tx.query(
            `INSERT INTO ${table} (id,business_id,entity_id,capacity,active) VALUES ($1,$2,$3,$4,$5)`,
            [capacityId, tx.businessId, id, capacity, active],
          );
        }
        await auditDirectory(
          tx,
          active ? "capacity_activated" : "capacity_deactivated",
          capacityId,
        );
        return { id: capacityId, active };
      },
    );
  }

  async grantCompanyContact(
    authority: BusinessAuthority,
    businessId: unknown,
    key: unknown,
    input: {
      companyId: unknown;
      personId: unknown;
      intendedEmail: unknown;
      permissions: unknown;
    },
  ) {
    const companyId = requireId(input.companyId);
    const personId = requireId(input.personId);
    const email = normalizeDirectoryEmail(input.intendedEmail);
    const permissions = contactScope(input.permissions);
    const staff =
      authority.caller === "operator" &&
      authority.effectivePermissions.has(directoryPermissions.manageContacts);
    const rule: BusinessCommandAccess = staff
      ? {
          permission: directoryPermissions.manageContacts,
          allowedCallers: ["operator"],
        }
      : {
          permission: directoryPermissions.delegateContacts,
          allowedCallers: scopedSelfCallers,
        };
    return runDirectoryCommand(
      this.pool,
      authority,
      businessId,
      rule,
      "directory.grant-contact",
      key,
      [companyId, personId, email, permissions],
      async (tx) => {
        await requireDirectoryPerson(tx, personId);
        const existing = await tx.query(
          `SELECT id FROM op.company_contacts WHERE business_id = $1 AND company_id = $2 AND person_id = $3
         AND revoked_at IS NULL`,
          [tx.businessId, companyId, personId],
        );
        if (existing.rowCount) throw new DirectoryRejected();
        const id = await allocatePlatformId(tx);
        await tx.query(
          `INSERT INTO op.company_contacts (id, business_id, company_id, person_id, intended_email, permissions)
         VALUES ($1, $2, $3, $4, $5, $6::text[])`,
          [id, tx.businessId, companyId, personId, email, permissions],
        );
        await auditDirectory(tx, "contact_granted", id);
        return { id };
      },
      async (tx) => {
        await requireCompany(tx, companyId);
        if (staff) return;
        const actor = (
          await tx.query<{ person_id: string; permissions: string[] }>(
            `SELECT contact.person_id, contact.permissions
         FROM op.company_contacts AS contact JOIN op.business_people AS person
           ON person.business_id = contact.business_id AND person.id = contact.person_id
         WHERE contact.business_id = $1 AND contact.company_id = $2 AND person.user_id = $3
           AND contact.accepted_at IS NOT NULL AND contact.revoked_at IS NULL
           AND person.archived_at IS NULL AND person.blocked_at IS NULL`,
            [tx.businessId, companyId, tx.actorId],
          )
        ).rows[0];
        if (
          !actor ||
          actor.person_id === personId ||
          !actor.permissions.includes("company.contacts.delegate") ||
          permissions.some(
            (permission) => !actor.permissions.includes(permission),
          )
        )
          throw new DirectoryRejected();
      },
    );
  }

  async acceptCompanyContact(
    authority: BusinessAuthority,
    businessId: unknown,
    key: unknown,
    contact: unknown,
    verifiedEmail: unknown,
  ) {
    const contactId = requireId(contact);
    const email = normalizeDirectoryEmail(verifiedEmail);
    return runDirectoryCommand(
      this.pool,
      authority,
      businessId,
      {
        permission: directoryPermissions.acceptContact,
        allowedCallers: scopedSelfCallers,
      },
      "directory.accept-contact",
      key,
      [contactId, email],
      async (tx) => {
        const grant = (
          await tx.query<{
            person_id: string;
            company_id: string;
            accepted_at: Date | null;
          }>(
            `SELECT person_id, company_id, accepted_at FROM op.company_contacts
           WHERE business_id = $1 AND id = $2 AND intended_email = $3 AND revoked_at IS NULL`,
            [tx.businessId, contactId, email],
          )
        ).rows[0];
        if (!grant) throw new DirectoryRejected();
        const person = await requireDirectoryPerson(tx, grant.person_id);
        if (person.user_id !== tx.actorId) throw new DirectoryRejected();
        await requireCompany(tx, grant.company_id);
        if (!grant.accepted_at) {
          await tx.query(
            "UPDATE op.company_contacts SET accepted_at = clock_timestamp() WHERE business_id = $1 AND id = $2",
            [tx.businessId, contactId],
          );
          await auditDirectory(tx, "contact_accepted", contactId);
        }
        return { id: contactId };
      },
    );
  }

  async requireRepresentation(
    authority: BusinessAuthority,
    businessId: unknown,
    company: unknown,
    permission: ContactPermission,
  ) {
    const companyId = requireId(company);
    const scope = contactScope([permission])[0];
    const access = BusinessAccess.authorize(authority, businessId, {
      permission: directoryPermissions.represent,
      allowedCallers: scopedSelfCallers,
    });
    return withBusinessTransaction(this.pool, access, async (tx) => {
      await requireCompany(tx, companyId);
      const row = await tx.query(
        `SELECT contact.id FROM op.company_contacts AS contact JOIN op.business_people AS person
           ON person.business_id = contact.business_id AND person.id = contact.person_id
         WHERE contact.business_id = $1 AND contact.company_id = $2 AND person.user_id = $3
           AND $4 = ANY(contact.permissions) AND contact.accepted_at IS NOT NULL AND contact.revoked_at IS NULL
           AND person.archived_at IS NULL AND person.blocked_at IS NULL`,
        [tx.businessId, companyId, tx.actorId, scope],
      );
      if (row.rowCount !== 1) throw new DirectoryRejected();
      return { companyId };
    });
  }
}
