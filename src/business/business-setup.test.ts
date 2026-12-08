/// <reference types="emscripten" />
import { deepStrictEqual, equal, ok, rejects } from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { createPgConfig } from "@electric-sql/pglite/node-postgres";
import { Pool } from "pg";
import {
  BusinessSetup,
  BusinessSetupConflict,
  BusinessSetupRejected,
} from "./business-setup.js";

test("owner setup is atomic and intended Google ownership claims are scoped and single-use", async (t) => {
  const db = new PGlite();
  const pool = new Pool({ ...createPgConfig(db), max: 1 });
  t.after(async () => {
    await pool.end();
    await db.close();
  });
  await db.exec(`
    CREATE ROLE fixture_onboarding NOLOGIN NOBYPASSRLS;
    CREATE SCHEMA op;
    GRANT USAGE ON SCHEMA op TO fixture_onboarding;
    CREATE TABLE op.id_epoch_counters (epoch_milliseconds bigint PRIMARY KEY, last_sequence numeric NOT NULL);
    CREATE TABLE op.businesses (id text PRIMARY KEY, name text NOT NULL, status text NOT NULL);
    CREATE TABLE op.business_owners (
      business_id text NOT NULL REFERENCES op.businesses(id), user_id text NOT NULL, PRIMARY KEY (business_id, user_id)
    );
    CREATE TABLE op.business_owner_claims (
      business_id text PRIMARY KEY REFERENCES op.businesses(id), claim_digest text UNIQUE, email_digest text,
      expires_at timestamptz NOT NULL, consumed_at timestamptz, accepted_user_id text
    );
    CREATE TABLE op.business_setup_requests (
      actor_id text NOT NULL, key_digest text NOT NULL, input_digest text NOT NULL,
      business_id text NOT NULL REFERENCES op.businesses(id), PRIMARY KEY (actor_id, key_digest)
    );
    CREATE TABLE op.business_setup_audit (id text PRIMARY KEY, business_id text, actor_id text CHECK (actor_id <> '1Z'), event text);
    GRANT SELECT, INSERT, UPDATE ON op.id_epoch_counters TO fixture_onboarding;
    GRANT INSERT ON op.businesses, op.business_owners, op.business_setup_audit TO fixture_onboarding;
    GRANT SELECT, INSERT ON op.business_owner_claims, op.business_setup_requests TO fixture_onboarding;
    GRANT UPDATE (accepted_user_id, consumed_at) ON op.business_owner_claims TO fixture_onboarding;
    ALTER TABLE op.businesses ENABLE ROW LEVEL SECURITY;
    ALTER TABLE op.businesses FORCE ROW LEVEL SECURITY;
    ALTER TABLE op.business_owner_claims ENABLE ROW LEVEL SECURITY;
    ALTER TABLE op.business_owner_claims FORCE ROW LEVEL SECURITY;
    ALTER TABLE op.business_setup_requests ENABLE ROW LEVEL SECURITY;
    ALTER TABLE op.business_setup_requests FORCE ROW LEVEL SECURITY;
    CREATE POLICY fixture_business ON op.businesses FOR INSERT TO fixture_onboarding
      WITH CHECK (id = nullif(current_setting('dailio.business_id', true), '') AND status = 'draft');
    CREATE POLICY fixture_claims ON op.business_owner_claims TO fixture_onboarding
      USING (business_id = nullif(current_setting('dailio.business_id', true), '')
        AND claim_digest = nullif(current_setting('dailio.owner_claim', true), ''))
      WITH CHECK (business_id = nullif(current_setting('dailio.business_id', true), ''));
    CREATE POLICY fixture_requests ON op.business_setup_requests TO fixture_onboarding
      USING (actor_id = nullif(current_setting('dailio.actor_id', true), ''))
      WITH CHECK (actor_id = nullif(current_setting('dailio.actor_id', true), '')
        AND business_id = nullif(current_setting('dailio.business_id', true), ''));
  `);
  await pool.query("SET ROLE fixture_onboarding");

  const setup = new BusinessSetup(pool, randomBytes(32), 600);
  const owner = { kind: "owner", userId: "1A" } as const;
  const representative = {
    kind: "representative",
    userId: "1B",
    canCreateBusiness: true,
  } as const;
  const ownerRequest = { name: "Owner setup", key: "owner-setup-fixture" };
  await rejects(
    setup.createDraft(
      { kind: "owner", userId: "1Z" },
      { name: "Must roll back", key: "rollback-setup-fixture" },
    ),
    { code: "23514" },
  );
  const ownerDraft = await setup.createDraft(owner, ownerRequest);
  deepStrictEqual(await setup.createDraft(owner, ownerRequest), ownerDraft);
  await rejects(
    setup.createDraft(owner, { ...ownerRequest, name: "Different name" }),
    BusinessSetupConflict,
  );
  equal(ownerDraft.claimToken, undefined);

  const representativeRequest = {
    name: "Representative setup",
    key: "representative-fixture",
    intendedOwnerEmail: "new-owner@example.test",
  };
  await rejects(
    setup.createDraft(
      { ...representative, canCreateBusiness: false },
      representativeRequest,
    ),
    BusinessSetupRejected,
  );
  const draft = await setup.createDraft(representative, representativeRequest);
  ok(draft.claimToken);
  deepStrictEqual(
    await setup.createDraft(representative, representativeRequest),
    draft,
  );
  await rejects(
    setup.acceptOwnership(
      {
        userId: "1C",
        verifiedGoogleEmail: representativeRequest.intendedOwnerEmail,
      },
      ownerDraft.businessId,
      draft.claimToken,
    ),
    BusinessSetupRejected,
  );
  await rejects(
    setup.acceptOwnership(
      { userId: "1C", verifiedGoogleEmail: "wrong@example.test" },
      draft.businessId,
      draft.claimToken,
    ),
    BusinessSetupRejected,
  );

  await pool.query("RESET ROLE");
  deepStrictEqual(
    (await pool.query("SELECT business_id, user_id FROM op.business_owners"))
      .rows,
    [{ business_id: ownerDraft.businessId, user_id: "1A" }],
  );
  await pool.query("SET ROLE fixture_onboarding");
  const claimant = {
    userId: "1C",
    verifiedGoogleEmail: "NEW-owner@example.test",
  };
  const accepted = await Promise.all([
    setup.acceptOwnership(claimant, draft.businessId, draft.claimToken),
    setup.acceptOwnership(claimant, draft.businessId, draft.claimToken),
  ]);
  deepStrictEqual(accepted, [
    { businessId: draft.businessId, status: "draft" },
    { businessId: draft.businessId, status: "draft" },
  ]);
  await rejects(
    setup.acceptOwnership(
      { ...claimant, userId: "1D" },
      draft.businessId,
      draft.claimToken,
    ),
    BusinessSetupRejected,
  );
  await rejects(
    pool.query("UPDATE op.business_setup_audit SET event = 'altered'"),
    { code: "42501" },
  );

  await pool.query("RESET ROLE");
  deepStrictEqual(
    (
      await pool.query(
        "SELECT user_id FROM op.business_owners ORDER BY user_id",
      )
    ).rows,
    [{ user_id: "1A" }, { user_id: "1C" }],
  );
  deepStrictEqual((await pool.query("SELECT status FROM op.businesses")).rows, [
    { status: "draft" },
    { status: "draft" },
  ]);
  deepStrictEqual(
    (
      await pool.query(
        "SELECT event FROM op.business_setup_audit ORDER BY event",
      )
    ).rows,
    [
      { event: "owner_draft_created" },
      { event: "ownership_accepted" },
      { event: "representative_draft_created" },
    ],
  );
});
