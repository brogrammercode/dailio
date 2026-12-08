import { deepStrictEqual, equal, rejects } from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import { BusinessAccessDenied } from "../platform/business-access.js";
import { DirectoryRejected } from "./directory-command.js";
import {
  actor,
  businessA as a,
  businessB as b,
  directoryFixture,
} from "./directory-fixture.js";
import { BusinessDirectory, directoryPermissions } from "./directory.js";
import { StaffAdmissions, staffPermissions as p } from "./staff-admissions.js";

test("staff invitations and self-requests activate only the intended person and approved ordinary roles", async (t) => {
  const pool = await directoryFixture(t, async (db) => {
    await db.exec(`
      CREATE TABLE op.staff_roles (id text PRIMARY KEY, business_id text NOT NULL, archived_at timestamptz, UNIQUE(business_id,id));
      INSERT INTO op.staff_roles VALUES ('10A','2A',NULL),('10B','2B',NULL),('11A','2A',NULL);
      CREATE TABLE op.staff_role_assignments (
        id text PRIMARY KEY, business_id text, person_id text, role_id text, revoked_at timestamptz,
        FOREIGN KEY(business_id,person_id) REFERENCES op.business_people(business_id,id),
        FOREIGN KEY(business_id,role_id) REFERENCES op.staff_roles(business_id,id)
      );
      CREATE UNIQUE INDEX fixture_active_role ON op.staff_role_assignments(business_id,person_id,role_id) WHERE revoked_at IS NULL;
      CREATE TABLE op.staff_admissions (
        id text PRIMARY KEY, business_id text, person_id text, kind text, state text,
        token_digest text UNIQUE, intended_email text, role_ids text[], expires_at timestamptz, decided_at timestamptz,
        FOREIGN KEY(business_id,person_id) REFERENCES op.business_people(business_id,id)
      );
      GRANT SELECT ON op.staff_roles TO fixture_directory;
      GRANT SELECT, INSERT, UPDATE ON op.staff_role_assignments, op.staff_admissions TO fixture_directory;
    `);
    for (const table of [
      "staff_roles",
      "staff_role_assignments",
      "staff_admissions",
    ]) {
      await db.exec(`
        ALTER TABLE op.${table} ENABLE ROW LEVEL SECURITY;
        ALTER TABLE op.${table} FORCE ROW LEVEL SECURITY;
        CREATE POLICY fixture_scope ON op.${table} TO fixture_directory
         USING (business_id = nullif(current_setting('dailio.business_id', true), ''))
         WITH CHECK (business_id = nullif(current_setting('dailio.business_id', true), ''));
      `);
    }
  });
  const admissions = new StaffAdmissions(pool, randomBytes(32), 600);
  const directory = new BusinessDirectory(pool);
  const owner = {
    ...actor("1A", a, [p.manage, directoryPermissions.manage]),
    delegableRoleIds: new Set(["10A", "11A"]),
  };
  const applicant = actor(
    "1B",
    a,
    [p.accept, p.self, directoryPermissions.associateSelf],
    "customer-qr",
  );
  const outsider = actor(
    "1C",
    a,
    [p.accept, p.self, directoryPermissions.associateSelf],
    "customer-qr",
  );
  const operatorB = {
    ...actor("1A", b, [p.manage, directoryPermissions.manage]),
    delegableRoleIds: new Set(["10B"]),
  };
  const email = "join@example.test";
  const person = await directory.createPerson(
    owner,
    a,
    "staff-person-created",
    { name: "New staff", intendedEmail: email },
  );
  const foreign = await directory.createPerson(
    operatorB,
    b,
    "staff-foreign-created",
    { name: "Foreign", intendedEmail: email },
  );
  await rejects(
    admissions.invite(
      { ...owner, delegableRoleIds: new Set(["10B"]) },
      a,
      "invite-foreign-role",
      {
        personId: person.id,
        intendedEmail: email,
        roleIds: ["10B"],
      },
    ),
    DirectoryRejected,
  );
  await rejects(
    admissions.invite(owner, a, "invite-foreign-person", {
      personId: foreign.id,
      intendedEmail: email,
      roleIds: ["10A"],
    }),
    DirectoryRejected,
  );
  await rejects(
    admissions.invite(owner, a, "invite-owner-role", {
      personId: person.id,
      intendedEmail: email,
      roleIds: ["OWNER"],
    }),
    DirectoryRejected,
  );

  const inviteInput = {
    personId: person.id,
    intendedEmail: email,
    roleIds: ["10A"],
  };
  const invite = await admissions.invite(
    owner,
    a,
    "approved-staff-invite",
    inviteInput,
  );
  deepStrictEqual(
    await admissions.invite(owner, a, "approved-staff-invite", inviteInput),
    invite,
  );
  await rejects(
    admissions.acceptInvite(
      applicant,
      b,
      "accept-foreign-invite",
      invite.token,
      email,
    ),
    BusinessAccessDenied,
  );
  await rejects(
    admissions.acceptInvite(
      outsider,
      a,
      "accept-mismatched-email",
      invite.token,
      "wrong@example.test",
    ),
    DirectoryRejected,
  );
  const admitted = await admissions.acceptInvite(
    applicant,
    a,
    "accept-approved-invite",
    invite.token,
    email,
  );
  deepStrictEqual(admitted, { id: invite.id });
  deepStrictEqual(
    await admissions.acceptInvite(
      applicant,
      a,
      "accept-approved-invite",
      invite.token,
      email,
    ),
    admitted,
  );
  await rejects(
    admissions.acceptInvite(
      outsider,
      a,
      "reuse-consumed-invitation",
      invite.token,
      email,
    ),
    DirectoryRejected,
  );

  const revoked = await admissions.invite(
    owner,
    a,
    "invite-for-revocation",
    inviteInput,
  );
  await admissions.revokeInvite(owner, a, "revoke-pending-invite", revoked.id);
  await rejects(
    admissions.acceptInvite(
      applicant,
      a,
      "use-revoked-invitation",
      revoked.token,
      email,
    ),
    DirectoryRejected,
  );
  await rejects(
    admissions.revokeInvite(owner, a, "revoke-accepted-invite", invite.id),
    DirectoryRejected,
  );

  const expired = await admissions.invite(
    owner,
    a,
    "invite-for-expiry",
    inviteInput,
  );
  await pool.query("RESET ROLE");
  await pool.query(
    "UPDATE op.staff_admissions SET expires_at = clock_timestamp() WHERE id = $1",
    [expired.id],
  );
  await pool.query("SET ROLE fixture_directory");
  await rejects(
    admissions.acceptInvite(
      applicant,
      a,
      "use-expired-invitation",
      expired.token,
      email,
    ),
    DirectoryRejected,
  );
  const applicant2 = await directory.createPerson(
    owner,
    a,
    "staff-second-created",
    {
      name: "Self applicant",
      intendedEmail: "self@example.test",
    },
  );
  await directory.associateVerifiedPerson(outsider, a, "self@example.test");
  await rejects(
    admissions.requestAccess(
      applicant,
      a,
      "request-as-another-person",
      applicant2.id,
    ),
    DirectoryRejected,
  );
  const pending = await admissions.requestAccess(
    outsider,
    a,
    "staff-self-request",
    applicant2.id,
  );
  deepStrictEqual(
    await admissions.requestAccess(
      outsider,
      a,
      "staff-self-repeat",
      applicant2.id,
    ),
    pending,
  );
  const team = await directory.createTeam(
    owner,
    a,
    "staff-team-requested",
    "Team",
  );
  await rejects(
    directory.addTeamMember(
      owner,
      a,
      "team-add-pending-staff",
      team.id,
      applicant2.id,
    ),
    DirectoryRejected,
  );
  await rejects(
    admissions.approveRequest(
      { ...outsider, delegableRoleIds: new Set(["11A"]) },
      a,
      "staff-self-approve",
      pending.id,
      ["11A"],
    ),
    BusinessAccessDenied,
  );
  await admissions.approveRequest(
    owner,
    a,
    "staff-request-approval",
    pending.id,
    ["11A"],
  );
  await directory.addTeamMember(
    owner,
    a,
    "team-add-approved-staff",
    team.id,
    applicant2.id,
  );

  await pool.query("RESET ROLE");
  deepStrictEqual(
    (
      await pool.query(
        "SELECT role_id FROM op.staff_role_assignments WHERE revoked_at IS NULL ORDER BY role_id",
      )
    ).rows,
    [{ role_id: "10A" }, { role_id: "11A" }],
  );
  equal(
    (
      await pool.query(
        "SELECT count(*)::text AS total FROM op.person_capacities WHERE capacity = 'staff' AND active",
      )
    ).rows[0]?.total,
    "2",
  );
  deepStrictEqual(
    (
      await pool.query(
        "SELECT count(*)::text AS total FROM op.directory_command_responses WHERE result::text LIKE $1",
        ["%" + invite.token + "%"],
      )
    ).rows,
    [{ total: "0" }],
  );
});
