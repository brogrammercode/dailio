import { deepStrictEqual, equal } from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import type { AddressInfo, Server } from "node:net";
import { test } from "node:test";
import { directoryFixture } from "../business/directory-fixture.js";
import { verifiedEmailDigest } from "../identity/email-proof.js";
import type { PostgresPool } from "../platform/postgres-transaction.js";
import { createApplication } from "./application.js";

test("permanent browser QR scopes disclosure and claims across Businesses", async (t) => {
  const unified = randomUUID();
  const person = randomUUID();
  const ambiguous = randomUUID();
  const archived = randomUUID();
  const module = randomUUID();
  const other = randomUUID();
  let inspect = async () => ({});
  const pool = await directoryFixture(t, async (db) => {
    await db.exec(`
      CREATE ROLE fixture_qr_lookup NOLOGIN NOSUPERUSER NOBYPASSRLS;
      GRANT fixture_qr_lookup TO fixture_directory;
      GRANT USAGE ON SCHEMA op TO fixture_qr_lookup;
      ALTER TABLE op.business_people ADD COLUMN customer_qr uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE;
      CREATE TABLE op.businesses(id text PRIMARY KEY,name text,status text,customer_qr uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE);
      CREATE TABLE op.module_qr_purposes(id text PRIMARY KEY,business_id text,module_id text,label text,customer_qr uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE);
      CREATE TABLE op.module_activations(business_id text,module_id text,disabled_at timestamptz);
      ALTER TABLE op.module_activations ADD COLUMN revision int DEFAULT 1;
      CREATE TABLE op.customer_form_releases(business_id text,module_id text,purpose_id text,record_type_id text,revision int,field_ids text[]);
      GRANT SELECT ON op.customer_form_releases TO fixture_directory;
      GRANT SELECT ON op.businesses,op.module_qr_purposes,op.module_activations TO fixture_directory;
      GRANT SELECT (id,customer_qr) ON op.businesses TO fixture_qr_lookup;
      GRANT SELECT (id,business_id,customer_qr) ON op.business_people,op.module_qr_purposes TO fixture_qr_lookup;
      INSERT INTO op.businesses VALUES ('2A','Training Café','active','${unified}'),('2B','Second Business','archived','${other}');
      INSERT INTO op.business_people (id,business_id,name,intended_email,customer_qr,archived_at) VALUES
        ('3A','2A','Private Name','right@example.test','${person}',NULL),
        ('3B','2B','Other Private Name','right@example.test',gen_random_uuid(),NULL),
        ('3C','2A','First Duplicate','duplicate@example.test','${ambiguous}',NULL),
        ('3D','2A','Second Duplicate','duplicate@example.test',gen_random_uuid(),NULL),
        ('3E','2A','Archived Private','archived@example.test','${archived}',now());
      INSERT INTO op.person_capacities VALUES ('4A','2A','3A','customer',true),('4B','2B','3B','customer',true),
        ('4C','2A','3C','customer',true),('4D','2A','3D','customer',true);
      INSERT INTO op.module_qr_purposes VALUES ('5A','2A','6A','Service request','${module}');
      INSERT INTO op.module_activations VALUES ('2A','6A',NULL);
    `);
    for (const [table, scope] of [
      ["businesses", "id"],
      ["module_qr_purposes", "business_id"],
      ["module_activations", "business_id"],
      ["customer_form_releases", "business_id"],
    ])
      await db.exec(`ALTER TABLE op.${table} ENABLE ROW LEVEL SECURITY;
      ALTER TABLE op.${table} FORCE ROW LEVEL SECURITY;
      CREATE POLICY scoped ON op.${table} TO fixture_directory USING (${scope}=current_setting('dailio.business_id',true));`);
    for (const table of ["businesses", "business_people", "module_qr_purposes"])
      await db.exec(`CREATE POLICY qr_scope ON op.${table} TO fixture_qr_lookup
        USING (customer_qr=nullif(current_setting('dailio.customer_qr',true),'')::uuid);`);
    inspect = async () =>
      db.transaction(async (tx) => {
        await tx.exec("SET LOCAL ROLE NONE");
        return (
          await tx.query(`SELECT
      (SELECT user_id FROM op.business_people WHERE id='3A') AS linked,
      (SELECT user_id FROM op.business_people WHERE id='3B') AS other,
      (SELECT user_id FROM op.business_people WHERE id='3C') AS ambiguous,
      (SELECT count(*)::int FROM op.directory_audit WHERE event='person_linked') AS audits,
      (SELECT count(*)::int FROM op.directory_event_outbox WHERE event='person_linked') AS events`)
        ).rows[0] as object;
      });
  });

  const lookupPool: PostgresPool = {
    async connect() {
      const client = await pool.connect();
      const query = client.query.bind(client);
      const release = client.release.bind(client);
      return {
        query: (async (statement: string, parameters?: unknown[]) => {
          const result = await query(statement, parameters);
          if (statement === "BEGIN")
            await query("SET LOCAL ROLE fixture_qr_lookup");
          return result;
        }) as typeof client.query,
        release,
      };
    },
  };
  const origin = "https://public.example.test";
  const accounts = new Map<
    string,
    { sessionId: string; userId: string; emailProof?: string }
  >();
  const account = (userId: string, email?: string) => {
    const key = randomBytes(32).toString("base64url");
    const emailProof = verifiedEmailDigest(email);
    accounts.set(key, {
      sessionId: "9A",
      userId,
      ...(emailProof ? { emailProof } : {}),
    });
    return key;
  };
  const wrong = account("1A", "wrong@example.test");
  const right = account("1B", "Right@example.test");
  const unverified = account("1C");
  const duplicate = account("1D", "duplicate@example.test");
  const app = await createApplication(
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    {
      browserOrigin: origin,
      lookupPool,
      businessPool: pool,
      sessions: {
        async authenticate(token) {
          return typeof token === "string" ? accounts.get(token) : undefined;
        },
      },
    },
  );
  t.after(() => app.close());
  await app.listen(0, "127.0.0.1");
  const { port } = (app.getHttpServer() as Server).address() as AddressInfo;
  const get = (path: string) =>
    fetch(`http://127.0.0.1:${port}/v1/customer/qr/${path}`);
  const continueQr = (code: string, key?: string, input = {}, from = origin) =>
    fetch(`http://127.0.0.1:${port}/v1/customer/qr/${code}/continue`, {
      method: "POST",
      body: JSON.stringify(input),
      headers: {
        Origin: from,
        "Content-Type": "application/json",
        ...(key ? { Cookie: "__Host-op-access=" + key } : {}),
      },
    });
  const publicInfo = await get("p-" + person);
  equal(publicInfo.headers.get("cache-control"), "no-store");
  deepStrictEqual(await publicInfo.json(), { businessName: "Training Café" });
  equal((await get("m-" + person)).status, 404);
  equal((await get("p-" + randomUUID())).status, 404);
  equal((await get("p-" + person + "?businessId=2B")).status, 404);
  equal((await get("b-" + other)).status, 404);
  equal((await continueQr("p-" + person)).status, 401);
  equal(
    (await continueQr("p-" + person, right, { personId: "3B" })).status,
    422,
  );
  equal(
    (await continueQr("p-" + person, right, {}, "https://wrong.example.test"))
      .status,
    403,
  );
  for (const [code, key] of [
    [person, wrong],
    [person, unverified],
    [ambiguous, duplicate],
  ] as const)
    deepStrictEqual(await (await continueQr("p-" + code, key)).json(), {
      businessName: "Training Café",
      state: "account-unavailable",
    });
  deepStrictEqual(await inspect(), {
    linked: null,
    other: null,
    ambiguous: null,
    audits: 0,
    events: 0,
  });
  const approved = {
    businessName: "Training Café",
    state: "ready",
    purpose: "unified",
  };
  for (const code of [
    "p-" + person,
    "p-" + person,
    "p-" + archived,
    "b-" + unified,
  ])
    deepStrictEqual(await (await continueQr(code, right)).json(), approved);
  deepStrictEqual(await (await continueQr("m-" + module, right)).json(), {
    businessName: "Training Café",
    state: "ready",
    purpose: "custom-form",
    label: "Service request",
  });
  deepStrictEqual(await inspect(), {
    linked: "1B",
    other: null,
    ambiguous: null,
    audits: 1,
    events: 1,
  });
});
