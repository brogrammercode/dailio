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
import type { PostgresPool } from "../platform/postgres-transaction.js";
import { createApplication } from "./application.js";

test("customer form actions enforce exact releases, current permissions and one audited effect", async (t) => {
  const qr = randomUUID();
  let inspect = async () => ({});
  const { pool, command } = await configurationFixture(
    t,
    configurationCommands,
    async (db) => {
      await seedPublicationRuntime(db);
      await seedModuleQrPurpose(db, qr);
      await seedCustomerFormReleases(db);
      await db.exec(`
      ALTER TABLE op.businesses ADD COLUMN name text NOT NULL DEFAULT 'Training Café';
      INSERT INTO op.business_people(id,business_id,name,user_id) VALUES ('17A','2A','Private customer','1E'),('17B','2B','Foreign customer','1F');
      INSERT INTO op.person_capacities VALUES ('18A','2A','17A','customer',true),('18B','2B','17B','customer',true);
      CREATE ROLE fixture_customer_lookup NOLOGIN NOSUPERUSER NOBYPASSRLS;
      GRANT fixture_customer_lookup TO fixture_directory;
      GRANT USAGE ON SCHEMA op TO fixture_customer_lookup;
      GRANT SELECT(id,business_id,customer_qr) ON op.module_qr_purposes TO fixture_customer_lookup;
      CREATE POLICY fixture_qr_lookup ON op.module_qr_purposes TO fixture_customer_lookup
        USING(customer_qr=nullif(current_setting('dailio.customer_qr',true),'')::uuid);
    `);
      inspect = async () =>
        db.transaction(async (tx) => {
          await tx.exec("SET LOCAL ROLE NONE");
          return (
            await tx.query(`SELECT
        (SELECT count(*)::int FROM op.custom_records WHERE created_by='1E') AS records,
        (SELECT count(*)::int FROM op.directory_audit WHERE event='customer_form_submitted') AS audits,
        (SELECT count(*)::int FROM op.directory_event_outbox WHERE event='customer_form_submitted') AS events`)
          ).rows[0] as object;
        });
    },
  );
  const lookupPool: PostgresPool = {
    async connect() {
      const client = await pool.connect();
      const query = client.query.bind(client);
      return {
        query: (async (statement: string, parameters?: unknown[]) => {
          const result = await query(statement, parameters);
          if (statement === "BEGIN")
            await query("SET LOCAL ROLE fixture_customer_lookup");
          return result;
        }) as typeof client.query,
        release: client.release.bind(client),
      };
    },
  };
  const right = randomBytes(32).toString("base64url");
  const foreign = randomBytes(32).toString("base64url");
  const origin = "https://form.example.test";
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
          return token === right
            ? { userId: "1E", sessionId: "8A" }
            : token === foreign
              ? {
                  userId: "1F",
                  sessionId: "8B",
                }
              : undefined;
        },
      },
    },
  );
  t.after(() => app.close());
  await app.listen(0, "127.0.0.1");
  const { port } = (app.getHttpServer() as Server).address() as AddressInfo;
  const send = (
    route: "continue" | "actions",
    input: object = {},
    key = "",
    account = right,
  ) =>
    fetch(`http://127.0.0.1:${port}/v1/customer/qr/m-${qr}/${route}`, {
      method: "POST",
      body: JSON.stringify(input),
      headers: {
        "Content-Type": "application/json",
        Origin: origin,
        Cookie: "__Host-op-access=" + account,
        "Idempotency-Key": key,
      },
    });
  const release = (revision: number, fieldIds: string[], purposeId = "16A") =>
    command(
      "2A",
      "configuration.customer-form.release",
      "customer-release-" +
        revision +
        "-" +
        fieldIds.join("-") +
        "-" +
        purposeId,
      {
        resourceId: "6A",
        expectedVersion: revision,
        input: { purposeId, typeId: "10A", fieldIds },
      },
    );
  const offer = async () =>
    (await (await send("continue")).json()) as {
      actions?: {
        id: string;
        expectedVersion: number;
        configurationVersion: number;
        fields: { id: string }[];
      }[];
    };
  equal((await offer()).actions, undefined);
  equal((await release(1, ["7D"])).status, 422);
  equal((await release(1, ["7A"], "16B")).status, 403);
  equal((await release(1, ["7A"])).status, 200);
  const [first] = (await offer()).actions ?? [];
  deepStrictEqual(first, {
    id: "customer.form.submit@1",
    expectedVersion: 1,
    configurationVersion: 1,
    fields: [{ id: "7A", label: "Code", kind: "short-text", required: true }],
  });
  const body = {
    actionId: first!.id,
    expectedVersion: 1,
    configurationVersion: 1,
    values: { "7A": "Sample" },
  };
  const key = "fixture-customer-form-command";
  equal((await send("actions", body, key, foreign)).status, 403);
  equal(
    (
      await send(
        "actions",
        { ...body, values: { ...body.values, "7C": true } },
        key,
      )
    ).status,
    403,
  );
  equal(
    (await send("actions", { ...body, businessId: "2B" }, key)).status,
    422,
  );
  const accepted = await send("actions", body, key);
  equal(accepted.status, 200);
  const receipt = await accepted.json();
  deepStrictEqual(await (await send("actions", body, key)).json(), receipt);
  equal(
    (await send("actions", { ...body, values: { "7A": "Changed" } }, key))
      .status,
    409,
  );
  deepStrictEqual(await inspect(), { records: 1, audits: 1, events: 1 });

  equal(
    (
      await command("2A", "configuration.field.rename", "form-changing-field", {
        resourceId: "6A",
        expectedVersion: 1,
        input: { fieldId: "7A", label: "Reference" },
      })
    ).status,
    200,
  );
  const target = { resourceId: "6A", expectedVersion: 2 };
  equal(
    (
      await command("2A", "configuration.preview.run", "form-preview-new-v2", {
        ...target,
        input: {
          synthetic: true,
          label: "New reference",
          recordTypeId: "10A",
          persona: "editor",
          expected: "accepted",
          simulatedAt: "2026-12-08T00:00:00Z",
          values: { "7A": "Sample" },
        },
      })
    ).status,
    200,
  );
  equal(
    (
      await command(
        "2A",
        "configuration.module.publish",
        "form-publish-new-v2",
        {
          ...target,
          input: {},
        },
      )
    ).status,
    200,
  );
  equal((await send("actions", body, key + "-stale")).status, 412);
  equal((await offer()).actions, undefined);
  equal((await release(2, ["7A", "7C"])).status, 200);
  const [refreshed] = (await offer()).actions ?? [];
  equal(refreshed?.configurationVersion, 2);
  deepStrictEqual(
    refreshed?.fields.map(({ id }) => id),
    ["7A", "7C"],
  );
  deepStrictEqual(await inspect(), { records: 1, audits: 1, events: 1 });
});
