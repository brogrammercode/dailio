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

test("publication requires exact preview, waits for affected work and restores history as a fresh draft", async (t) => {
  const { pool, command } = await configurationFixture(
    t,
    configurationCommands,
    async (db) => {
      await seedRecordRuntime(db);
      await db.exec(`
      ALTER TABLE op.module_revisions ADD COLUMN restored_from integer;
      ALTER TABLE op.module_publications ADD COLUMN published_by text;
      ALTER TABLE op.module_publications ADD COLUMN effect_id text UNIQUE;
      GRANT INSERT ON op.module_publications TO fixture_directory;
      GRANT UPDATE (revision) ON op.module_activations TO fixture_directory;
      CREATE TABLE op.preview_scenarios(id text,business_id text,module_id text,revision integer,record_type_id text,
        actor_id text,scenario jsonb,simulated_at timestamptz,expected text,outcome text,effect_id text,passed boolean,
        simulated_effects jsonb,scenario_label text,created_at timestamptz DEFAULT clock_timestamp());
      CREATE TABLE op.workflow_definition_versions(id text,business_id text,published_at timestamptz,superseded_at timestamptz);
      CREATE TABLE op.workflow_field_dependencies(business_id text,workflow_version_id text,module_id text,field_id text);
      CREATE TABLE op.workflow_runs(id text,business_id text,workflow_version_id text,finished_at timestamptz);
      CREATE TABLE op.module_ongoing_work(business_id text,module_id text,revision integer,work_id text,kind text,finished_at timestamptz,
        PRIMARY KEY(business_id,module_id,work_id));
      GRANT INSERT ON op.preview_scenarios,op.module_ongoing_work TO fixture_directory;
      GRANT UPDATE (finished_at) ON op.module_ongoing_work TO fixture_directory;
      INSERT INTO op.config_modules VALUES ('6C','2A'),('6D','2A');
      INSERT INTO op.custom_record_types VALUES ('10C','2A','6C','Related'),('10D','2A','6D','Independent');
      INSERT INTO op.module_fields VALUES ('7H','2A','6C','10C','relationship');
      INSERT INTO op.module_relationships VALUES ('7H','2A','6C','10C','10A','many-to-many');
      INSERT INTO op.module_revisions (business_id,module_id,revision,label,created_by,fields) VALUES
        ('2A','6C',1,'Related','1A','{"7H":{"label":"Related","archived":false}}'),
        ('2A','6D',1,'Independent','1A','{}');
      INSERT INTO op.module_publications (business_id,module_id,revision) VALUES ('2A','6C',1),('2A','6D',1);
      INSERT INTO op.module_activations VALUES ('2A','6C',1,NULL),('2A','6D',1,NULL);
    `);
      for (const table of [
        "preview_scenarios",
        "workflow_definition_versions",
        "workflow_field_dependencies",
        "workflow_runs",
        "module_ongoing_work",
      ]) {
        await db.exec(`GRANT SELECT ON op.${table} TO fixture_directory;
        ALTER TABLE op.${table} ENABLE ROW LEVEL SECURITY;
        ALTER TABLE op.${table} FORCE ROW LEVEL SECURITY;
        CREATE POLICY fixture_scope ON op.${table} TO fixture_directory
          USING (business_id=current_setting('dailio.business_id',true))
          WITH CHECK (business_id=current_setting('dailio.business_id',true));`);
      }
    },
  );
  const name = "configuration.module.publish";
  const draft = { resourceId: "6A", expectedVersion: 2, input: {} };
  const run = (request: object, suffix: string) =>
    command("2A", name, "publication-test-" + suffix, request);
  const preview = (version: number, expected: string, key: string) =>
    command("2A", "configuration.preview.run", key, {
      resourceId: "6A",
      expectedVersion: version,
      input: {
        synthetic: true,
        label: "Example",
        recordTypeId: "10A",
        simulatedAt: "2026-12-08T00:00:00Z",
        persona: "editor",
        expected,
        values: { "7A": "Example" },
      },
    });
  equal(
    (
      await command(
        "2A",
        "configuration.field.rename",
        "publication-rename-1",
        {
          resourceId: "6A",
          expectedVersion: 1,
          input: { fieldId: "7A", label: "Renamed" },
        },
      )
    ).status,
    200,
  );
  equal(
    (await command("2A", name, "publication-no-access", draft, "staff")).status,
    403,
  );
  equal((await run({ ...draft, resourceId: "6B" }, "foreign")).status, 403);
  equal((await run({ ...draft, input: { force: true } }, "force")).status, 422);
  equal((await run({ ...draft, expectedVersion: 1 }, "stale")).status, 412);
  equal((await run(draft, "retry")).status, 409);
  equal((await preview(2, "invalid", "preview-misclassified")).status, 200);
  const failed = await run(draft, "retry");
  equal(((await failed.json()) as { code: string }).code, "PREVIEW_REQUIRED");
  equal((await preview(2, "accepted", "preview-corrected-01")).status, 200);

  const context = {
    businessId: "2A",
    actorId: "1A",
    caller: "operator" as const,
  };
  equal(
    await withVerifiedBusinessContext(pool, context, (tx) =>
      beginModuleWork(tx, "6C", 1, "12A", "subscription"),
    ),
    true,
  );
  equal(
    await withVerifiedBusinessContext(pool, context, (tx) =>
      beginModuleWork(tx, "6D", 1, "12B", "attendance"),
    ),
    true,
  );
  const blocked = await run(draft, "retry");
  equal(
    ((await blocked.json()) as { code: string }).code,
    "PUBLICATION_BLOCKED",
  );
  await withVerifiedBusinessContext(pool, context, (tx) =>
    finishModuleWork(tx, "6C", "12A"),
  );
  const published = await run(draft, "retry");
  equal(published.status, 200);
  const response = await published.json();
  deepStrictEqual(response, { id: "6A", publishedVersion: 2 });
  deepStrictEqual(await (await run(draft, "retry")).json(), response);
  equal((await run(draft, "already")).status, 409);

  const restored = await command(
    "2A",
    "configuration.module.restore-draft",
    "publication-restore-01",
    {
      ...draft,
      input: { publishedVersion: 1 },
    },
  );
  equal(restored.status, 200);
  deepStrictEqual(await restored.json(), {
    id: "6A",
    draftVersion: 3,
    restoredFrom: 1,
  });
  equal((await run({ ...draft, expectedVersion: 3 }, "restored")).status, 409);
  equal((await preview(3, "accepted", "preview-restored-01")).status, 200);
  equal((await run({ ...draft, expectedVersion: 3 }, "restored")).status, 200);
  await withVerifiedBusinessContext(pool, context, async (tx) => {
    deepStrictEqual(
      (
        await tx.query(
          "SELECT revision,fields->'7A'->>'label' AS label FROM op.module_revisions WHERE business_id=$1 AND module_id=$2 ORDER BY revision",
          ["2A", "6A"],
        )
      ).rows,
      [
        { revision: 1, label: "Code" },
        { revision: 2, label: "Renamed" },
        { revision: 3, label: "Code" },
      ],
    );
    equal(
      (
        await tx.query(
          "SELECT revision FROM op.module_activations WHERE business_id=$1 AND module_id=$2",
          ["2A", "6A"],
        )
      ).rows[0]?.revision,
      3,
    );
  });
});
