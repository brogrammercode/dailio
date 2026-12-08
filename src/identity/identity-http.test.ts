/// <reference types="emscripten" />
import { deepStrictEqual, equal, match, ok } from "node:assert/strict";
import { randomBytes } from "node:crypto";
import type { AddressInfo, Server } from "node:net";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { createPgConfig } from "@electric-sql/pglite/node-postgres";
import { Pool } from "pg";
import { createApplication } from "../api/application.js";
import { ApplicationSessions } from "./application-sessions.js";
import { InvalidGoogleIdentity } from "./google-identity.js";
import { GoogleSignIn } from "./google-sign-in.js";
import { PostgresGoogleSignInStore } from "./postgres-google-sign-in-store.js";

test("browser and mobile identity routes use isolated credential transports and revocable sessions", async (t) => {
  const db = new PGlite();
  const pool = new Pool({ ...createPgConfig(db), max: 1 });
  t.after(async () => {
    await pool.end();
    await db.close();
  });
  await db.exec(`
    CREATE SCHEMA op;
    CREATE TABLE op.id_epoch_counters (epoch_milliseconds bigint PRIMARY KEY, last_sequence numeric NOT NULL);
    CREATE TABLE op.users (id text PRIMARY KEY);
    CREATE TABLE op.google_identities (issuer text, subject text, user_id text REFERENCES op.users(id), PRIMARY KEY (issuer, subject));
    CREATE TABLE op.google_sign_in_intents (
      state_digest text PRIMARY KEY, browser_binding_digest text NOT NULL, nonce text NOT NULL,
      expires_at timestamptz NOT NULL, consumed_at timestamptz
    );
    CREATE TABLE op.sessions (
      id text PRIMARY KEY, user_id text NOT NULL REFERENCES op.users(id), access_digest text NOT NULL UNIQUE,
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
  const origin = "https://operator.example.test";
  const app = await createApplication({
    browserOrigin: origin,
    sessions,
    signIn: new GoogleSignIn(new PostgresGoogleSignInStore(pool), {
      async verify(token, nonce) {
        if (token !== nonce) throw new InvalidGoogleIdentity();
        return {
          issuer: "https://accounts.google.com",
          subject: "synthetic-http-owner",
        };
      },
    }),
  });
  t.after(() => app.close());
  await app.listen(0, "127.0.0.1");
  const { port } = (app.getHttpServer() as Server).address() as AddressInfo;
  const send = (
    endpoint: string,
    headers: Record<string, string> = {},
    input: object = {},
  ) =>
    fetch(`http://127.0.0.1:${port}/v1/identity/${endpoint}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(input),
    });

  const forbiddenOrigin = await send("browser/intents", {
    origin: "https://other.example.test",
  });
  equal(forbiddenOrigin.status, 403);
  equal(forbiddenOrigin.headers.getSetCookie().length, 0);
  const start = await send("browser/intents", { origin });
  equal(start.status, 201);
  equal(start.headers.get("cache-control"), "no-store");
  const intent = (await start.json()) as { state: string; nonce: string };
  const binding = start.headers.getSetCookie()[0];
  ok(binding);
  match(
    binding,
    /^__Host-op-binding=.+; Path=\/; Secure; HttpOnly; SameSite=Strict$/,
  );
  const bindingCookie = binding.split(";", 1)[0]!;
  equal(
    (
      await send(
        "browser/finish",
        { origin },
        { state: intent.state, idToken: intent.nonce },
      )
    ).status,
    401,
  );
  const finish = await send(
    "browser/finish",
    { origin, cookie: bindingCookie },
    { state: intent.state, idToken: intent.nonce },
  );
  equal(finish.status, 204);
  equal(await finish.text(), "");
  const browserCookies = finish.headers.getSetCookie();
  equal(browserCookies.length, 2);
  for (const cookie of browserCookies)
    match(cookie, /; Secure; HttpOnly; SameSite=Strict$/);
  const browserPair = browserCookies
    .map((cookie) => cookie.split(";", 1)[0])
    .join("; ");
  equal(
    (
      await send(
        "browser/finish",
        { origin, cookie: bindingCookie },
        { state: intent.state, idToken: intent.nonce },
      )
    ).status,
    401,
  );
  equal((await send("mobile/refresh", { cookie: browserPair })).status, 401);
  equal((await send("browser/refresh", { origin })).status, 401);

  const mobileBinding = randomBytes(32).toString("base64url");
  const mobileStart = await send(
    "mobile/intents",
    {},
    { clientBinding: mobileBinding },
  );
  equal(mobileStart.status, 201);
  const mobileIntent = (await mobileStart.json()) as {
    state: string;
    nonce: string;
  };
  const mobileFinish = await send(
    "mobile/finish",
    {},
    {
      state: mobileIntent.state,
      idToken: mobileIntent.nonce,
      clientBinding: mobileBinding,
    },
  );
  equal(mobileFinish.status, 200);
  equal(mobileFinish.headers.getSetCookie().length, 0);
  const mobile = (await mobileFinish.json()) as {
    accessToken: string;
    refreshToken: string;
    sessionId: string;
  };
  deepStrictEqual(Object.keys(mobile).sort(), [
    "accessToken",
    "refreshToken",
    "sessionId",
  ]);

  const loggedOut = await send("browser/logout", {
    origin,
    cookie: browserPair,
  });
  equal(loggedOut.status, 204);
  equal(loggedOut.headers.getSetCookie().length, 3);
  ok(
    loggedOut.headers
      .getSetCookie()
      .every((cookie) => cookie.includes("Max-Age=0")),
  );
  equal(
    (await send("browser/refresh", { origin, cookie: browserPair })).status,
    401,
  );
  ok(await sessions.authenticate(mobile.accessToken));
  equal(
    (
      await send("mobile/logout-all", {
        authorization: `Bearer ${mobile.accessToken}`,
      })
    ).status,
    204,
  );
  equal(await sessions.authenticate(mobile.accessToken), undefined);
});
