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
import { BusinessDirectory, directoryPermissions as d } from "./directory.js";
import { BusinessOwnership, ownershipPermissions as p } from "./ownership.js";

test("verified transfer installs ownership before removal and concurrent requests preserve the last owner", async (t) => {
  const pool = await directoryFixture(t, async (db) => {
    await db.exec(`
      CREATE ROLE fixture_ownership NOLOGIN NOBYPASSRLS;
      GRANT fixture_directory TO fixture_ownership;
      CREATE TABLE op.business_owners (
        business_id text NOT NULL, user_id text NOT NULL, revoked_at timestamptz,
        PRIMARY KEY(business_id,user_id)
      );
      INSERT INTO op.business_owners (business_id,user_id) VALUES ('2A','1A'),('2B','1A'),('2B','1C');
      CREATE TABLE op.ownership_transfers (
        id text PRIMARY KEY, business_id text NOT NULL, outgoing_user_id text NOT NULL, incoming_user_id text NOT NULL,
        incoming_person_id text NOT NULL, token_digest text UNIQUE, email_digest text NOT NULL,
        expires_at timestamptz NOT NULL, accepted_at timestamptz, revoked_at timestamptz,
        FOREIGN KEY(business_id,outgoing_user_id) REFERENCES op.business_owners(business_id,user_id),
        FOREIGN KEY(business_id,incoming_person_id) REFERENCES op.business_people(business_id,id)
      );
      CREATE TABLE op.ownership_security_outbox (
        id text PRIMARY KEY, business_id text NOT NULL, event text NOT NULL, subject_id text NOT NULL,
        recipient_user_ids text[] NOT NULL
      );
      GRANT SELECT, INSERT ON op.business_owners, op.ownership_transfers TO fixture_ownership;
      GRANT UPDATE (revoked_at) ON op.business_owners TO fixture_ownership;
      GRANT UPDATE (accepted_at, revoked_at) ON op.ownership_transfers TO fixture_ownership;
      GRANT INSERT ON op.ownership_security_outbox TO fixture_ownership;
    `);
    for (const table of [
      "business_owners",
      "ownership_transfers",
      "ownership_security_outbox",
    ]) {
      await db.exec(`
        ALTER TABLE op.${table} ENABLE ROW LEVEL SECURITY;
        ALTER TABLE op.${table} FORCE ROW LEVEL SECURITY;
        CREATE POLICY fixture_ownership_scope ON op.${table} TO fixture_ownership
           USING (business_id = nullif(current_setting('dailio.business_id', true), ''))
           WITH CHECK (business_id = nullif(current_setting('dailio.business_id', true), ''));
      `);
    }
  });
  const directory = new BusinessDirectory(pool);
  const owner = actor("1A", a, [p.manage, d.manage]);
  const incoming = actor("1B", a, [d.associateSelf, p.accept, p.manage]);
  const outsider = actor("1C", a, [p.manage, p.accept]);
  const person = await directory.createPerson(
    owner,
    a,
    "ownership-incoming-person",
    {
      name: "Incoming owner",
      intendedEmail: "next-owner@example.test",
    },
  );
  await directory.associateVerifiedPerson(
    incoming,
    a,
    "next-owner@example.test",
  );
  await rejects(
    pool.query("UPDATE op.business_owners SET revoked_at = clock_timestamp()"),
    { code: "42501" },
  );

  await pool.query("RESET ROLE");
  await pool.query("SET ROLE fixture_ownership");
  const ownership = new BusinessOwnership(pool, randomBytes(32), 600);
  await rejects(
    ownership.beginTransfer(
      outsider,
      a,
      "ownership-false-direct",
      person.id,
      "next-owner@example.test",
    ),
    DirectoryRejected,
  );
  await rejects(
    ownership.relinquish(owner, a, "ownership-sole-relinquish"),
    DirectoryRejected,
  );
  const cancelled = await ownership.beginTransfer(
    owner,
    a,
    "ownership-cancel-example",
    person.id,
    "next-owner@example.test",
  );
  await ownership.revokeTransfer(
    owner,
    a,
    "ownership-cancel-command",
    cancelled.id,
  );
  await rejects(
    ownership.acceptTransfer(
      incoming,
      a,
      "ownership-accept-cancelled",
      cancelled.token,
      "next-owner@example.test",
    ),
    DirectoryRejected,
  );

  const pending = await ownership.beginTransfer(
    owner,
    a,
    "ownership-transfer-example",
    person.id,
    "next-owner@example.test",
  );
  deepStrictEqual(
    await ownership.beginTransfer(
      owner,
      a,
      "ownership-transfer-example",
      person.id,
      "next-owner@example.test",
    ),
    pending,
  );
  await rejects(
    ownership.acceptTransfer(
      incoming,
      b,
      "ownership-wrong-business",
      pending.token,
      "next-owner@example.test",
    ),
    BusinessAccessDenied,
  );
  await rejects(
    ownership.acceptTransfer(
      incoming,
      a,
      "ownership-wrong-email",
      pending.token,
      "wrong@example.test",
    ),
    DirectoryRejected,
  );
  await rejects(
    ownership.acceptTransfer(
      outsider,
      a,
      "ownership-wrong-user",
      pending.token,
      "next-owner@example.test",
    ),
    DirectoryRejected,
  );
  await rejects(
    ownership.relinquish(owner, a, "ownership-before-acceptance"),
    DirectoryRejected,
  );
  const accepted = await ownership.acceptTransfer(
    incoming,
    a,
    "ownership-correct-accept",
    pending.token,
    "next-owner@example.test",
  );
  deepStrictEqual(
    await ownership.acceptTransfer(
      incoming,
      a,
      "ownership-correct-accept",
      pending.token,
      "next-owner@example.test",
    ),
    accepted,
  );
  await rejects(
    ownership.beginTransfer(
      owner,
      a,
      "ownership-outgoing-privilege",
      person.id,
      "next-owner@example.test",
    ),
    DirectoryRejected,
  );
  await rejects(
    ownership.relinquish(incoming, a, "ownership-after-acceptance"),
    DirectoryRejected,
  );

  const removals = await Promise.allSettled([
    ownership.relinquish(
      actor("1A", b, [p.manage]),
      b,
      "ownership-parallel-revoke-a",
    ),
    ownership.relinquish(
      actor("1C", b, [p.manage]),
      b,
      "ownership-parallel-revoke-c",
    ),
  ]);
  equal(removals.filter((result) => result.status === "fulfilled").length, 1);
  await rejects(pool.query("DELETE FROM op.ownership_security_outbox"), {
    code: "42501",
  });

  await pool.query("RESET ROLE");
  deepStrictEqual(
    (
      await pool.query(
        "SELECT user_id FROM op.business_owners WHERE business_id = $1 AND revoked_at IS NULL",
        [a],
      )
    ).rows,
    [{ user_id: "1B" }],
  );
  equal(
    (
      await pool.query(
        "SELECT user_id FROM op.business_owners WHERE business_id = $1 AND revoked_at IS NULL",
        [b],
      )
    ).rowCount,
    1,
  );
  deepStrictEqual(
    (
      await pool.query(
        "SELECT event,recipient_user_ids FROM op.ownership_security_outbox WHERE business_id = $1",
        [a],
      )
    ).rows,
    [{ event: "ownership_transferred", recipient_user_ids: ["1A", "1B"] }],
  );
  equal(
    (
      await pool.query(
        "SELECT event FROM op.directory_audit WHERE business_id = $1 AND event = 'ownership_transferred'",
        [a],
      )
    ).rowCount,
    1,
  );
});
