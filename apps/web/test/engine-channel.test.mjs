import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { test } from "node:test";
import { devices } from "playwright-core";
import { browserFixture } from "./browser-fixture.mjs";
import { createApplication } from "../../../dist/api/application.js";
import { configurationCommands } from "../../../dist/configuration/command-catalogue.js";
import { configurationFixture } from "../../../dist/configuration/definition-fixture.js";
import {
  seedCustomerFormReleases,
  seedModuleQrPurpose,
} from "../../../dist/configuration/customer-form-fixture.js";
import { seedPublicationRuntime } from "../../../dist/configuration/publication-fixture.js";
import { ProtectedCommands } from "../../../dist/platform/protected-commands.js";

test("Phase 3 browser-to-API journey publishes configuration and submits a scoped customer record", async (t) => {
  const qr = randomUUID();
  const { pool } = await configurationFixture(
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
      CREATE ROLE fixture_engine_qr NOLOGIN NOSUPERUSER NOBYPASSRLS;
      GRANT fixture_engine_qr TO fixture_directory;
      GRANT USAGE ON SCHEMA op TO fixture_engine_qr;
      GRANT SELECT(id,business_id,customer_qr) ON op.module_qr_purposes TO fixture_engine_qr;
      CREATE POLICY fixture_qr_lookup ON op.module_qr_purposes TO fixture_engine_qr
        USING(customer_qr=nullif(current_setting('dailio.customer_qr',true),'')::uuid);
      CREATE TABLE op.representative_grants(id text PRIMARY KEY,business_id text,representative_user_id text,scopes text[],
        revoked_at timestamptz,expires_at timestamptz);
      INSERT INTO op.representative_grants VALUES ('9A','2A','1R',ARRAY['configuration.read','configuration.edit-draft','configuration.preview','configuration.publish'],NULL,now()+interval '1 hour');
      GRANT SELECT ON op.representative_grants TO fixture_directory;
      ALTER TABLE op.representative_grants ENABLE ROW LEVEL SECURITY;
      ALTER TABLE op.representative_grants FORCE ROW LEVEL SECURITY;
      CREATE POLICY fixture_rep ON op.representative_grants TO fixture_directory
        USING(business_id=current_setting('dailio.business_id',true) AND representative_user_id=current_setting('dailio.actor_id',true));
    `);
    },
  );
  const { browser, base } = await browserFixture(t);
  const browserOrigin = new URL(base).origin;
  const accounts = new Map();
  const sessions = {
    async authenticate(value) {
      const userId = accounts.get(value);
      return userId ? { sessionId: "8A", userId } : undefined;
    },
  };
  const lookupPool = {
    async connect() {
      const client = await pool.connect();
      return {
        async query(statement, parameters) {
          const result = await client.query(statement, parameters);
          if (statement === "BEGIN")
            await client.query("SET LOCAL ROLE fixture_engine_qr");
          return result;
        },
        release: client.release.bind(client),
      };
    },
  };
  const api = await createApplication(
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    {
      browserOrigin,
      lookupPool,
      businessPool: pool,
      sessions,
    },
    {
      browserOrigin,
      pool,
      sessions,
      async isActiveRepresentative(id) {
        return id === "1R";
      },
      commands: new ProtectedCommands(pool, configurationCommands),
    },
  );
  t.after(() => api.close());
  await api.listen(0, "127.0.0.1");
  const upstream = `http://127.0.0.1:${api.getHttpServer().address().port}`;
  async function entry(userId, options = {}) {
    const context = await browser.newContext(options);
    const key = randomBytes(32).toString("base64url");
    accounts.set(key, userId);
    await context.addCookies([
      {
        name: "__Host-op-access",
        value: key,
        domain: new URL(base).hostname,
        path: "/",
        secure: true,
        httpOnly: true,
        sameSite: "Strict",
      },
    ]);
    const page = await context.newPage();
    await page.route("**/v1/**", async (route) => {
      const incoming = route.request();
      const url = new URL(incoming.url());
      const headers = await incoming.allHeaders();
      delete headers.host;
      const response = await fetch(upstream + url.pathname + url.search, {
        method: incoming.method(),
        headers,
        ...(incoming.postDataBuffer()
          ? { body: incoming.postDataBuffer() }
          : {}),
      });
      await route.fulfill({
        status: response.status,
        headers: Object.fromEntries(response.headers),
        body: Buffer.from(await response.arrayBuffer()),
      });
    });
    return page;
  }
  const representative = await entry("1R");
  await representative.goto(new URL("/configure/2A", base).href);
  const newModule = representative.locator("form").filter({
    has: representative.getByRole("heading", { name: "Create module draft" }),
  });
  await newModule.getByLabel("Module name").fill("New equipment");
  await newModule.getByLabel("Record type").fill("Equipment");
  await newModule.getByLabel("Field name").fill("Equipment code");
  await newModule.getByRole("button", { name: "Create module draft" }).click();
  await representative
    .getByRole("heading", { name: "New equipment" })
    .waitFor();
  await representative.getByRole("button", { name: "Checklist" }).click();
  await representative
    .locator(".inline-form")
    .first()
    .getByLabel("Field name")
    .fill("Customer reference");
  await representative
    .getByRole("button", { name: "Save field name" })
    .first()
    .click();
  await representative
    .getByLabel("Customer reference", { exact: true })
    .fill("Synthetic preview");
  await representative
    .getByRole("button", { name: "Run synthetic preview" })
    .click();
  await representative.getByText("Synthetic preview passed.").waitFor();
  await representative
    .getByRole("button", { name: "Publish revision" })
    .click();
  await representative
    .getByRole("button", { name: "Publish", exact: true })
    .click();
  const release = representative.locator("form").filter({
    has: representative.getByRole("button", {
      name: "Release this form to customers",
    }),
  });
  await release.getByRole("checkbox", { name: "Customer reference" }).check();
  await release
    .getByRole("button", { name: "Release this form to customers" })
    .click();
  await release.waitFor({ state: "detached" });
  const url = await representative
    .getByRole("link", { name: "Request intake" })
    .getAttribute("href");

  const customer = await entry("1E", devices["Pixel 7"]);
  await customer.goto(new URL(url, base).href);
  await customer
    .getByLabel("Customer reference", { exact: true })
    .fill("Synthetic customer receipt");
  assert.equal(
    await customer.getByLabel("Inspected", { exact: true }).count(),
    0,
  );
  await customer.getByRole("button", { name: "Send request" }).click();
  await customer.getByText("Request confirmed.").waitFor();

  const foreign = await entry("1F", devices["Pixel 7"]);
  await foreign.goto(new URL(url, base).href);
  await foreign
    .getByText("There’s nothing you need to complete here right now.")
    .waitFor();
  assert.equal(
    await foreign.getByRole("button", { name: "Send request" }).count(),
    0,
  );
  assert.equal(
    await foreign.getByLabel("Customer reference", { exact: true }).count(),
    0,
  );
});
