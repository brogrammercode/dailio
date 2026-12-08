/// <reference types="emscripten" />
import { deepStrictEqual, equal, notEqual, ok } from "node:assert/strict";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { createPgConfig } from "@electric-sql/pglite/node-postgres";
import { Pool } from "pg";
import { ApplicationSessions } from "./application-sessions.js";

test("session rotation and reuse detection revoke only the intended global session", async (t) => {
  const db = new PGlite();
  const pool = new Pool({ ...createPgConfig(db), max: 1 });
  t.after(async () => {
    await pool.end();
    await db.close();
  });
  await db.exec(`
    CREATE SCHEMA op;
    CREATE TABLE op.id_epoch_counters (epoch_milliseconds bigint PRIMARY KEY, last_sequence numeric NOT NULL);
    CREATE TABLE op.sessions (
      id text PRIMARY KEY, user_id text NOT NULL, access_digest text NOT NULL UNIQUE,
      email_proof text, access_expires_at timestamptz NOT NULL, expires_at timestamptz NOT NULL, revoked_at timestamptz
    );
    CREATE TABLE op.session_refresh_tokens (
      digest text PRIMARY KEY, session_id text NOT NULL REFERENCES op.sessions(id), used_at timestamptz
    );
  `);

  const sessions = new ApplicationSessions(pool, {
    accessSeconds: 60,
    sessionSeconds: 600,
  });
  const original = await sessions.issue("1A");
  const second = await sessions.issue("1A");
  const other = await sessions.issue("1B");
  deepStrictEqual(await sessions.authenticate(original.accessToken), {
    userId: "1A",
    sessionId: original.sessionId,
  });
  await sessions.revoke("1B", original.sessionId);
  ok(await sessions.authenticate(original.accessToken));

  const rotated = await sessions.rotate(original.refreshToken);
  ok(rotated);
  equal(rotated.sessionId, original.sessionId);
  notEqual(rotated.accessToken, original.accessToken);
  equal(await sessions.authenticate(original.accessToken), undefined);
  ok(await sessions.authenticate(rotated.accessToken));

  const racing = await Promise.all([
    sessions.rotate(rotated.refreshToken),
    sessions.rotate(rotated.refreshToken),
  ]);
  equal(racing.filter(Boolean).length, 1);
  const winner = racing.find((result) => result !== undefined);
  ok(winner);
  equal(await sessions.authenticate(winner.accessToken), undefined);
  equal(await sessions.rotate(winner.refreshToken), undefined);
  ok(await sessions.authenticate(second.accessToken));

  await sessions.revokeAll("1A");
  equal(await sessions.authenticate(second.accessToken), undefined);
  ok(await sessions.authenticate(other.accessToken));
  await pool.query(
    "UPDATE op.sessions SET access_expires_at = clock_timestamp(), expires_at = clock_timestamp() WHERE id = $1",
    [other.sessionId],
  );
  equal(await sessions.authenticate(other.accessToken), undefined);
  equal(await sessions.rotate(other.refreshToken), undefined);

  const stored = await pool.query<{ digest: string }>(
    "SELECT digest FROM op.session_refresh_tokens",
  );
  ok(stored.rows.every(({ digest }) => /^[0-9a-f]{64}$/.test(digest)));
  ok(
    stored.rows.every(
      ({ digest }) =>
        digest !== original.refreshToken && digest !== winner.refreshToken,
    ),
  );
});
