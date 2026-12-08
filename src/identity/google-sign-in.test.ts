/// <reference types="emscripten" />
import { deepStrictEqual, equal, ok, rejects } from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { createPgConfig } from "@electric-sql/pglite/node-postgres";
import { Pool } from "pg";
import { InvalidGoogleIdentity } from "./google-identity.js";
import { GoogleSignIn } from "./google-sign-in.js";
import { PostgresGoogleSignInStore } from "./postgres-google-sign-in-store.js";

test("Google intent consumption and global identity binding use the real pg repository", async (t) => {
  const db = new PGlite();
  const pool = new Pool({ ...createPgConfig(db), max: 1 });
  t.after(async () => {
    await pool.end();
    await db.close();
  });
  // Only isolated, disposable fixture tables. The OP schema draft is never executed.
  await db.exec(`
    CREATE SCHEMA op;
    CREATE TABLE op.google_sign_in_intents (
      state_digest text PRIMARY KEY, browser_binding_digest text NOT NULL,
      nonce text NOT NULL, expires_at timestamptz NOT NULL, consumed_at timestamptz
    );
    CREATE TABLE op.id_epoch_counters (epoch_milliseconds bigint PRIMARY KEY, last_sequence numeric NOT NULL);
    CREATE TABLE op.users (id text PRIMARY KEY);
    CREATE TABLE op.google_identities (
      issuer text NOT NULL, subject text NOT NULL CHECK (subject <> 'synthetic-failure'),
      user_id text UNIQUE REFERENCES op.users(id), PRIMARY KEY (issuer, subject)
    );
  `);

  const binding = randomBytes(32).toString("base64url");
  const signIn = new GoogleSignIn(new PostgresGoogleSignInStore(pool), {
    async verify(token, nonce) {
      if (token === nonce)
        return {
          issuer: "https://accounts.google.com",
          subject: "synthetic-owner",
          verifiedEmail: "owner@example.test",
        };
      if (token === `fail:${nonce}`)
        return {
          issuer: "https://accounts.google.com",
          subject: "synthetic-failure",
        };
      throw new InvalidGoogleIdentity();
    },
  });

  const intent = await signIn.start(binding);
  await rejects(
    signIn.finish(
      intent.state,
      randomBytes(32).toString("base64url"),
      intent.nonce,
    ),
    InvalidGoogleIdentity,
  );
  await rejects(
    signIn.finish(intent.state, binding, "wrong-nonce"),
    InvalidGoogleIdentity,
  );
  const competing = await Promise.allSettled([
    signIn.finish(intent.state, binding, intent.nonce),
    signIn.finish(intent.state, binding, intent.nonce),
  ]);
  const successes = competing.filter(
    (outcome) => outcome.status === "fulfilled",
  );
  equal(successes.length, 1);
  ok(successes[0]);
  const account = successes[0].value;
  deepStrictEqual(Object.keys(account), ["userId", "emailProof"]);
  equal(account.emailProof?.length, 64);
  await rejects(
    signIn.finish(intent.state, binding, intent.nonce),
    InvalidGoogleIdentity,
  );

  const returningIntent = await signIn.start(binding);
  deepStrictEqual(
    await signIn.finish(returningIntent.state, binding, returningIntent.nonce),
    account,
  );
  const failedIntent = await signIn.start(binding);
  await rejects(
    signIn.finish(failedIntent.state, binding, `fail:${failedIntent.nonce}`),
    { code: "23514" },
  );
  deepStrictEqual(
    await signIn.finish(failedIntent.state, binding, failedIntent.nonce),
    account,
  );
  const expired = await signIn.start(binding);
  await pool.query(
    "UPDATE op.google_sign_in_intents SET expires_at = clock_timestamp() WHERE consumed_at IS NULL",
  );
  await rejects(
    signIn.finish(expired.state, binding, expired.nonce),
    InvalidGoogleIdentity,
  );
  deepStrictEqual((await pool.query("SELECT id FROM op.users")).rows, [
    { id: account.userId },
  ]);
  deepStrictEqual(
    (await pool.query("SELECT subject FROM op.google_identities")).rows,
    [{ subject: "synthetic-owner" }],
  );
});
