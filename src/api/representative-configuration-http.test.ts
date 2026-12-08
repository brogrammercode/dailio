import { deepStrictEqual, equal } from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import type { AddressInfo, Server } from "node:net";
import { test } from "node:test";
import { configurationCommands } from "../configuration/command-catalogue.js";
import {
  seedCustomerFormReleases,
  seedModuleQrPurpose,
} from "../configuration/customer-form-fixture.js";
import { configurationFixture } from "../configuration/definition-fixture.js";
import { seedPublicationRuntime } from "../configuration/publication-fixture.js";
import { ProtectedCommands } from "../platform/protected-commands.js";
import { createApplication } from "./application.js";

test("representative link rechecks granted scopes and uses the protected edit, preview and publish path", async (t) => {
  let expire = async () => {};
  const { pool } = await configurationFixture(
    t,
    configurationCommands,
    async (db) => {
      await seedPublicationRuntime(db);
      await seedModuleQrPurpose(db, randomUUID());
      await seedCustomerFormReleases(db);
      await db.exec(`
      ALTER TABLE op.businesses ADD COLUMN name text NOT NULL DEFAULT 'Training Café';
      CREATE TABLE op.representative_grants(id text PRIMARY KEY,business_id text,representative_user_id text,scopes text[],
        revoked_at timestamptz,expires_at timestamptz);
      INSERT INTO op.representative_grants VALUES ('9A','2A','1R',ARRAY['configuration.read','configuration.edit-draft','configuration.preview','configuration.publish'],NULL,now()+interval '1 hour'),
        ('9B','2A','1Q',ARRAY['configuration.read'],NULL,now()+interval '1 hour');
      GRANT SELECT ON op.representative_grants TO fixture_directory;
      ALTER TABLE op.representative_grants ENABLE ROW LEVEL SECURITY;
      ALTER TABLE op.representative_grants FORCE ROW LEVEL SECURITY;
      CREATE POLICY rep_scope ON op.representative_grants TO fixture_directory
        USING (business_id=current_setting('dailio.business_id',true) AND representative_user_id=current_setting('dailio.actor_id',true));
    `);
      expire = async () => {
        await db.transaction(async (tx) => {
          await tx.exec("SET LOCAL ROLE NONE");
          await tx.exec(
            "UPDATE op.representative_grants SET expires_at=clock_timestamp() WHERE id='9A'",
          );
        });
      };
    },
  );
  const keys = Object.fromEntries(
    ["1R", "1Q", "1A"].map((id) => [id, randomBytes(32).toString("base64url")]),
  );
  const origin = "https://configuration.example.test";
  const app = await createApplication(
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    {
      browserOrigin: origin,
      pool,
      sessions: {
        async authenticate(value) {
          const userId = Object.keys(keys).find((id) => keys[id] === value);
          return userId ? { sessionId: "8A", userId } : undefined;
        },
      },
      async isActiveRepresentative(id) {
        return id === "1R" || id === "1Q";
      },
      commands: new ProtectedCommands(pool, configurationCommands),
    },
  );
  t.after(() => app.close());
  await app.listen(0, "127.0.0.1");
  const { port } = (app.getHttpServer() as Server).address() as AddressInfo;
  const path = (business = "2A") =>
    `http://127.0.0.1:${port}/v1/representative/businesses/${business}/configuration`;
  const get = (resource = "", who = "1R", business = "2A") =>
    fetch(path(business) + resource, {
      headers: who ? { Cookie: "__Host-op-access=" + keys[who] } : {},
    });
  const post = (
    name: string,
    key: string,
    body: object,
    who = "1R",
    from = origin,
  ) =>
    fetch(path() + "/commands/" + name + "@1", {
      method: "POST",
      body: JSON.stringify(body),
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": key,
        Origin: from,
        Cookie: "__Host-op-access=" + keys[who],
      },
    });
  equal((await get("", "")).status, 401);
  equal((await get("", "1A")).status, 403);
  equal((await get("", "1R", "2B")).status, 403);
  equal((await get("/modules/6B")).status, 403);
  const initial = (await (await get()).json()) as { modules: { id: string }[] };
  deepStrictEqual(
    initial.modules.map((item) => item.id),
    ["6A"],
  );

  const change = {
    resourceId: "6A",
    expectedVersion: 1,
    input: { fieldId: "7A", label: "Edited from desktop" },
  };
  const rename = "configuration.field.rename";
  const key = "representative-rename-1";
  equal((await post(rename, key, change, "1Q")).status, 403);
  equal(
    (await post(rename, key, change, "1R", "https://invalid.example.test"))
      .status,
    403,
  );
  equal((await post("custom-record.create", key, { input: {} })).status, 403);
  equal((await post(rename, key, { ...change, resourceId: "6B" })).status, 403);
  const first = await post(rename, key, change);
  equal(first.status, 200);
  const receipt = await first.json();
  deepStrictEqual(await (await post(rename, key, change)).json(), receipt);
  equal(
    (await post(rename, "representative-rename-stale", change)).status,
    412,
  );
  const draft = (await (await get("/modules/6A")).json()) as {
    version: number;
    fields: { label: string }[];
  };
  equal(draft.version, 2);
  equal(draft.fields[0]?.label, "Edited from desktop");

  const publish = "configuration.module.publish";
  const target = { resourceId: "6A", expectedVersion: 2, input: {} };
  const rejected = await post(publish, "representative-publish", target);
  equal(rejected.status, 409);
  equal(((await rejected.json()) as { code: string }).code, "PREVIEW_REQUIRED");
  const preview = await post(
    "configuration.preview.run",
    "representative-preview",
    {
      ...target,
      input: {
        synthetic: true,
        label: "Synthetic representative test",
        recordTypeId: "10A",
        persona: "editor",
        expected: "accepted",
        simulatedAt: "2026-12-08T00:00:00Z",
        values: { "7A": "Test value" },
      },
    },
  );
  equal(preview.status, 200);
  equal(((await preview.json()) as { passed: boolean }).passed, true);
  deepStrictEqual(
    await (await post(publish, "representative-publish", target)).json(),
    { id: "6A", publishedVersion: 2 },
  );
  await expire();
  equal((await get()).status, 403);
  equal((await get("/modules/6A")).status, 403);
  equal((await post(publish, "representative-publish", target)).status, 403);
});
