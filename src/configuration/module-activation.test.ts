import { deepStrictEqual, equal } from "node:assert/strict";
import { test } from "node:test";
import { withVerifiedBusinessContext } from "../platform/business-transaction.js";
import {
  beginModuleWork,
  finishModuleWork,
} from "../platform/publication-locks.js";
import { configurationCommands } from "./command-catalogue.js";
import { configurationFixture } from "./definition-fixture.js";
import { seedRecordRuntime } from "./record-fixture.js";

test("a published blank module recovers from partial readiness before admitting linked records", async (t) => {
  let fixtureChange: (sql: string) => Promise<unknown>;
  const { command, pool, incoming } = await configurationFixture(
    t,
    configurationCommands,
    async (db) => {
      await seedRecordRuntime(db);
      fixtureChange = (sql) =>
        db.exec("RESET ROLE;" + sql + ";SET ROLE fixture_directory;");
      await db.exec(`
      ALTER TABLE op.module_activations ADD UNIQUE(business_id,module_id);
      ALTER TABLE op.module_publications ADD COLUMN published_by text;
      ALTER TABLE op.module_publications ADD COLUMN effect_id text UNIQUE;
      GRANT INSERT ON op.module_publications,op.module_activations TO fixture_directory;
      GRANT UPDATE (revision,disabled_at) ON op.module_activations TO fixture_directory;
      UPDATE op.business_entitlements SET revoked_at=clock_timestamp() WHERE business_id='2A';
      UPDATE op.module_activations SET disabled_at=clock_timestamp() WHERE business_id='2A';
      CREATE TABLE op.module_activation_attempts(id text PRIMARY KEY,business_id text,module_id text,revision integer,
        actor_id text,state text,checks jsonb);
      CREATE TABLE op.preview_scenarios(id text,business_id text,module_id text,revision integer,record_type_id text,
        actor_id text,scenario jsonb,scenario_label text,simulated_at timestamptz,expected text,outcome text,effect_id text,
        passed boolean,simulated_effects jsonb,created_at timestamptz DEFAULT clock_timestamp());
      CREATE TABLE op.workflow_definition_versions(id text,business_id text,published_at timestamptz,superseded_at timestamptz);
      CREATE TABLE op.workflow_field_dependencies(business_id text,workflow_version_id text,module_id text,field_id text);
      CREATE TABLE op.workflow_runs(id text,business_id text,workflow_version_id text,finished_at timestamptz);
      CREATE TABLE op.module_ongoing_work(business_id text,module_id text,revision integer,work_id text,kind text,finished_at timestamptz,
        PRIMARY KEY(business_id,module_id,work_id));
      GRANT SELECT,INSERT ON op.module_activation_attempts,op.preview_scenarios,op.module_ongoing_work TO fixture_directory;
      GRANT UPDATE (finished_at) ON op.module_ongoing_work TO fixture_directory;
      GRANT SELECT ON op.workflow_definition_versions,op.workflow_field_dependencies,op.workflow_runs TO fixture_directory;
    `);
      for (const table of [
        "module_activation_attempts",
        "preview_scenarios",
        "workflow_definition_versions",
        "workflow_field_dependencies",
        "workflow_runs",
        "module_ongoing_work",
      ]) {
        await db.exec(`ALTER TABLE op.${table} ENABLE ROW LEVEL SECURITY;
        ALTER TABLE op.${table} FORCE ROW LEVEL SECURITY;
        CREATE POLICY fixture_scope ON op.${table} TO fixture_directory
          USING (business_id=current_setting('dailio.business_id',true))
          WITH CHECK (business_id=current_setting('dailio.business_id',true));`);
      }
    },
  );
  const send = (name: string, key: string, body: object) =>
    command("2A", name, "readiness-test-" + key, body);
  const created = await send("configuration.module.create", "draft", {
    input: {
      label: "Restaurant checks",
      recordTypeLabel: "Check",
      fields: [{ kind: "short-text", label: "Note", required: true }],
    },
  });
  equal(created.status, 200);
  const blank = (await created.json()) as {
    id: string;
    recordTypeId: string;
    fields: { id: string }[];
  };
  const scalar = blank.fields[0]!.id;
  const relation = await send("configuration.relationship.add", "link", {
    resourceId: blank.id,
    expectedVersion: 1,
    input: {
      sourceTypeId: blank.recordTypeId,
      targetTypeId: "10A",
      label: "Related item",
      cardinality: "one-to-many",
    },
  });
  equal(relation.status, 200);
  const { fieldId } = (await relation.json()) as { fieldId: string };
  const activation = { resourceId: blank.id, expectedVersion: 2, input: {} };
  const activate = (key: string) =>
    send("configuration.module.activate", key, activation);
  const create = (key: string, values: object) =>
    send("custom-record.create", key, {
      resourceId: blank.recordTypeId,
      expectedVersion: 2,
      input: { values },
    });

  equal((await activate("unpublished")).status, 403);
  equal(
    (
      await send("configuration.preview.run", "preview", {
        ...activation,
        input: {
          synthetic: true,
          recordTypeId: blank.recordTypeId,
          label: "Sample",
          persona: "editor",
          expected: "accepted",
          simulatedAt: "2026-12-08T00:00:00Z",
          values: { [scalar]: "Sample" },
        },
      })
    ).status,
    200,
  );
  equal(
    (await send("configuration.module.publish", "publish", activation)).status,
    200,
  );
  await fixtureChange!(`INSERT INTO op.module_activation_providers VALUES ('2A','${blank.id}','fixture-mail');
    INSERT INTO op.business_provider_readiness VALUES ('2B','fixture-mail',clock_timestamp(),NULL)`);
  equal(
    (
      await command(
        "2A",
        "configuration.module.activate",
        "readiness-staff-01",
        activation,
        "staff",
      )
    ).status,
    403,
  );
  equal(
    (
      await send("configuration.module.activate", "foreign", {
        ...activation,
        resourceId: "6B",
      })
    ).status,
    403,
  );
  equal(
    (
      await send("configuration.module.activate", "stale", {
        ...activation,
        expectedVersion: 1,
      })
    ).status,
    412,
  );
  equal((await create("before-ready", { [scalar]: "Real item" })).status, 403);
  const pending = await (await activate("pending")).json();
  deepStrictEqual(pending, {
    id: blank.id,
    version: 2,
    state: "pending",
    checks: { entitlement: false, dependency: false, provider: false },
  });

  await fixtureChange!(
    "UPDATE op.business_entitlements SET revoked_at=NULL WHERE business_id='2A'; UPDATE op.module_activations SET disabled_at=NULL WHERE business_id='2A' AND module_id='6A'",
  );
  const partial = await (await activate("partial")).json();
  deepStrictEqual(partial, {
    id: blank.id,
    version: 2,
    state: "pending",
    checks: { entitlement: true, dependency: true, provider: false },
  });
  deepStrictEqual(await (await activate("pending")).json(), pending);
  equal((await create("before-ready", { [scalar]: "Real item" })).status, 403);

  await fixtureChange!(
    "INSERT INTO op.business_provider_readiness VALUES ('2A','fixture-mail',clock_timestamp(),NULL)",
  );
  const active = await (await activate("active")).json();
  deepStrictEqual(active, {
    id: blank.id,
    version: 2,
    state: "active",
    checks: { entitlement: true, dependency: true, provider: true },
  });
  deepStrictEqual(await (await activate("active")).json(), active);
  const target = await send("custom-record.create", "target", {
    resourceId: "10A",
    expectedVersion: 1,
    input: { values: { "7A": "Target" } },
  });
  equal(target.status, 200);
  const targetId = ((await target.json()) as { id: string }).id;
  const source = await create("linked", {
    [scalar]: "Real item",
    [fieldId]: [targetId],
  });
  equal(source.status, 200);
  const origin = ((await source.json()) as { id: string }).id;
  const reverse = (await (await incoming("2A", targetId)).json()) as {
    items: { sourceRecordId: string }[];
  };
  equal(reverse.items[0]?.sourceRecordId, origin);
  const ctx = { businessId: "2A", actorId: "1A", caller: "operator" as const };
  equal(
    await withVerifiedBusinessContext(pool, ctx, (tx) =>
      beginModuleWork(tx, blank.id, 2, "35A", "approval"),
    ),
    true,
  );
  equal(
    (
      await send("configuration.module.disable", "dependency-blocker", {
        resourceId: "6A",
        expectedVersion: 1,
        input: {},
      })
    ).status,
    409,
  );
  equal(
    (await send("configuration.module.disable", "work-blocker", activation))
      .status,
    409,
  );
  await withVerifiedBusinessContext(pool, ctx, (tx) =>
    finishModuleWork(tx, blank.id, "35A"),
  );
  await fixtureChange!(
    "UPDATE op.business_provider_readiness SET revoked_at=clock_timestamp() WHERE business_id='2A'",
  );
  equal((await create("provider-revoked", { [scalar]: "Denied" })).status, 409);
  equal((await incoming("2A", targetId)).status, 200);
  equal(
    (await send("configuration.module.disable", "work-blocker", activation))
      .status,
    200,
  );
  equal((await create("disabled", { [scalar]: "Denied" })).status, 403);
});
