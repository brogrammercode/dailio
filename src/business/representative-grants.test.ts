import { deepStrictEqual, equal, rejects } from "node:assert/strict";
import { test } from "node:test";
import { DirectoryRejected } from "./directory-command.js";
import {
  actor,
  businessA as a,
  businessB as b,
  directoryFixture,
} from "./directory-fixture.js";
import {
  RepresentativeGrants,
  representativeGrantPermission as manage,
} from "./representative-grants.js";

test("representative grants expire, renew and revoke without gaining operational authority", async (t) => {
  const pool = await directoryFixture(t, async (db) => {
    await db.exec(`
      CREATE ROLE fixture_rep_access NOLOGIN NOBYPASSRLS;
      GRANT USAGE ON SCHEMA op TO fixture_rep_access;
      CREATE TABLE op.business_owners (business_id text, user_id text, revoked_at timestamptz, PRIMARY KEY(business_id,user_id));
      INSERT INTO op.business_owners VALUES ('2A','1A',NULL),('2B','1A',NULL);
      CREATE TABLE op.representative_grants (
       id text PRIMARY KEY, business_id text NOT NULL, representative_user_id text NOT NULL, granted_by text NOT NULL,
       scopes text[] NOT NULL, expires_at timestamptz NOT NULL, expiry_noted_at timestamptz, revoked_at timestamptz
      );
      GRANT SELECT ON op.business_owners TO fixture_directory;
      GRANT SELECT, INSERT, UPDATE ON op.representative_grants TO fixture_directory;
      GRANT SELECT ON op.representative_grants TO fixture_rep_access;
      ALTER TABLE op.representative_grants ENABLE ROW LEVEL SECURITY;
      ALTER TABLE op.representative_grants FORCE ROW LEVEL SECURITY;
      CREATE POLICY fixture_rep_manage ON op.representative_grants TO fixture_directory
        USING (business_id = nullif(current_setting('dailio.business_id', true), ''))
        WITH CHECK (business_id = nullif(current_setting('dailio.business_id', true), ''));
      CREATE POLICY fixture_rep_read ON op.representative_grants FOR SELECT TO fixture_rep_access
        USING (business_id = nullif(current_setting('dailio.business_id', true), '')
          AND representative_user_id = nullif(current_setting('dailio.actor_id', true), ''));
    `);
  });

  const active = new Set(["1B"]);
  const service = new RepresentativeGrants(pool, pool, async (user) =>
    active.has(user),
  );
  const owner = actor("1A", a, [manage]);
  const fakeOwner = actor("1C", a, [manage]);
  await rejects(
    service.issue(fakeOwner, a, "fake-owner-rep-grant", "1B", [
      "configuration.read",
    ]),
    DirectoryRejected,
  );
  await rejects(
    service.issue(owner, a, "rep-grant-operational", "1B", [
      "attendance.punch.write",
    ]),
    DirectoryRejected,
  );
  await rejects(
    service.issue(owner, a, "rep-grant-to-nonstaff", "1C", [
      "configuration.read",
    ]),
    DirectoryRejected,
  );

  const grant = await service.issue(owner, a, "rep-grant-approved", "1B", [
    "configuration.read",
    "configuration.preview",
  ]);
  deepStrictEqual(
    await service.issue(owner, a, "rep-grant-approved", "1B", [
      "configuration.preview",
      "configuration.read",
    ]),
    grant,
  );
  await pool.query("RESET ROLE");
  const window = await pool.query<{ hours: number }>(
    "SELECT round(extract(epoch FROM (expires_at - clock_timestamp())) / 3600)::int AS hours FROM op.representative_grants WHERE id = $1",
    [grant.id],
  );
  equal(window.rows[0]?.hours, 24);
  await pool.query("SET ROLE fixture_rep_access");
  await rejects(pool.query("SELECT id FROM op.business_people"), {
    code: "42501",
  });
  deepStrictEqual(
    await service.authorizeConfiguration("1B", a, "configuration.preview"),
    { grantId: grant.id },
  );
  await rejects(
    service.authorizeConfiguration("1B", b, "configuration.preview"),
    DirectoryRejected,
  );
  await rejects(
    service.authorizeConfiguration("1B", a, "configuration.publish"),
    DirectoryRejected,
  );
  await rejects(
    service.authorizeConfiguration("1B", a, "directory.owner.manage"),
    DirectoryRejected,
  );
  active.delete("1B");
  await rejects(
    service.authorizeConfiguration("1B", a, "configuration.read"),
    DirectoryRejected,
  );
  active.add("1B");

  await pool.query("RESET ROLE");
  await pool.query(
    "UPDATE op.representative_grants SET expires_at = clock_timestamp() WHERE id = $1",
    [grant.id],
  );
  await pool.query("SET ROLE fixture_rep_access");
  await rejects(
    service.authorizeConfiguration("1B", a, "configuration.preview"),
    DirectoryRejected,
  );
  await pool.query("RESET ROLE");
  await pool.query("SET ROLE fixture_directory");
  deepStrictEqual(
    await service.recordExpired(owner, a, "record-grant-expiry", grant.id),
    { recorded: true },
  );
  deepStrictEqual(
    await service.recordExpired(
      owner,
      a,
      "record-grant-expiry-again",
      grant.id,
    ),
    { recorded: false },
  );
  await service.renew(owner, a, "renew-grant-explicit", grant.id, 180);
  await pool.query("RESET ROLE");
  await pool.query("SET ROLE fixture_rep_access");
  deepStrictEqual(
    await service.authorizeConfiguration("1B", a, "configuration.read"),
    { grantId: grant.id },
  );
  await pool.query("RESET ROLE");
  await pool.query("SET ROLE fixture_directory");
  await service.revoke(owner, a, "revoke-grant-explicit", grant.id);
  await rejects(
    service.renew(owner, a, "renew-revoked-grant", grant.id),
    DirectoryRejected,
  );
  await pool.query("RESET ROLE");
  await pool.query("SET ROLE fixture_rep_access");
  await rejects(
    service.authorizeConfiguration("1B", a, "configuration.read"),
    DirectoryRejected,
  );

  await pool.query("RESET ROLE");
  deepStrictEqual(
    (await pool.query("SELECT event FROM op.directory_audit ORDER BY event"))
      .rows,
    [
      { event: "representative_expired" },
      { event: "representative_granted" },
      { event: "representative_renewed" },
      { event: "representative_revoked" },
    ],
  );
});
