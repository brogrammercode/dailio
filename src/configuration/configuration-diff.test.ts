import { deepStrictEqual, equal } from "node:assert/strict";
import { test } from "node:test";
import { configurationCommands } from "./command-catalogue.js";
import { configurationFixture } from "./definition-fixture.js";
import { seedRecordRuntime } from "./record-fixture.js";

test("configuration diff shows scoped changes and authorized transitive impact without revealing hidden paths", async (t) => {
  const { command, diff } = await configurationFixture(
    t,
    configurationCommands,
    async (db) => {
      await seedRecordRuntime(db);
      await db.exec(`
      INSERT INTO op.config_modules VALUES ('6C','2A');
      INSERT INTO op.custom_record_types VALUES ('10C','2A','6C','Dependent');
      INSERT INTO op.module_fields VALUES
        ('7H','2A','6C','10C','relationship'),('7K','2A','6A','10A','calculated'),
        ('7L','2A','6C','10C','calculated'),('7M','2A','6C','10C','calculated');
      INSERT INTO op.module_relationships VALUES ('7H','2A','6C','10C','10A','many-to-many');
      UPDATE op.module_revisions SET fields=fields || '{
        "7K":{"label":"Base total","archived":false,"expression":{"kind":"field","id":"7F"},"resultType":"decimal"}}'
        WHERE business_id='2A' AND module_id='6A';
      INSERT INTO op.module_revisions (business_id,module_id,revision,label,created_by,fields) VALUES
        ('2A','6C',1,'Dependent module','1A','{
          "7H":{"label":"Source","archived":false},
          "7L":{"label":"Related total","archived":false,"expression":{"kind":"aggregate","operation":"sum","relationshipId":"7H","fieldId":"7F"},"resultType":"decimal"},
          "7M":{"label":"Final score","archived":false,"expression":{"kind":"field","id":"7L"},"resultType":"decimal"}}');
      INSERT INTO op.module_publications VALUES ('2A','6C',1);
      CREATE TABLE op.workflow_definition_versions (
        business_id text,id text,published_at timestamptz,superseded_at timestamptz,PRIMARY KEY(business_id,id));
      INSERT INTO op.workflow_definition_versions VALUES
        ('2A','27A',clock_timestamp(),NULL),('2B','27B',clock_timestamp(),NULL),
        ('2A','27C',clock_timestamp(),clock_timestamp());
      CREATE TABLE op.workflow_field_dependencies (
        business_id text,workflow_version_id text,module_id text,field_id text,
        FOREIGN KEY(business_id,workflow_version_id) REFERENCES op.workflow_definition_versions(business_id,id),
        FOREIGN KEY(business_id,module_id,field_id) REFERENCES op.module_fields(business_id,module_id,id));
      INSERT INTO op.workflow_field_dependencies VALUES
        ('2A','27A','6C','7M'),('2B','27B','6B','7B'),('2A','27C','6A','7K');
      GRANT SELECT ON op.workflow_definition_versions,op.workflow_field_dependencies TO fixture_directory;
      ALTER TABLE op.workflow_definition_versions ENABLE ROW LEVEL SECURITY;
      ALTER TABLE op.workflow_definition_versions FORCE ROW LEVEL SECURITY;
      CREATE POLICY fixture_scope ON op.workflow_definition_versions TO fixture_directory
        USING (business_id=nullif(current_setting('dailio.business_id',true),''));
      ALTER TABLE op.workflow_field_dependencies ENABLE ROW LEVEL SECURITY;
      ALTER TABLE op.workflow_field_dependencies FORCE ROW LEVEL SECURITY;
      CREATE POLICY fixture_scope ON op.workflow_field_dependencies TO fixture_directory
        USING (business_id=nullif(current_setting('dailio.business_id',true),''));
      INSERT INTO op.staff_role_permissions VALUES
        ('2A','4A','configuration.workflows.read','workflow',''),
        ('2A','4A','configuration.modules.read','module',''),
        ('2A','4A','configuration.modules.read','module','7F'),
        ('2A','4A','configuration.modules.read','module','7K'),
        ('2A','4A','configuration.modules.read','module','7M');
    `);
    },
  );
  const archive = {
    resourceId: "6A",
    expectedVersion: 1,
    input: { fieldId: "7F" },
  };
  equal(
    (
      await command(
        "2A",
        "configuration.field.archive",
        "fixture-archive-diff",
        archive,
      )
    ).status,
    200,
  );
  equal((await diff("2A", "6A", undefined, null)).status, 401);
  equal((await diff("2A", "6B")).status, 403);
  equal((await diff("2B", "6B")).status, 403);
  equal((await diff("2A", "6A", "7B")).status, 403);
  const current = await diff("2A", "6A");
  equal(current.status, 200);
  deepStrictEqual(await current.json(), {
    draftVersion: 2,
    publishedVersion: 1,
    label: "Checklist",
    changes: [
      {
        id: "7F",
        kind: "decimal",
        before: { label: "Rate", archived: false },
        after: { label: "Rate", archived: true },
      },
    ],
    warnings: [
      { fieldId: "7K", dependencyId: "7F" },
      { fieldId: "7L", dependencyId: "7F" },
    ],
  });
  const details = (await (await diff("2A", "6A", "7F")).json()) as {
    draftConsumers: { fieldId: string }[];
    draftWorkflows: unknown[];
  };
  deepStrictEqual(
    details.draftConsumers.map(({ fieldId }) => fieldId),
    ["7K", "7L", "7M"],
  );
  deepStrictEqual(details.draftWorkflows, [
    { workflowVersionId: "27A", fieldId: "7M" },
  ]);
  const staff = (await (await diff("2A", "6A", "7F", "staff")).json()) as {
    draftConsumers: { fieldId: string }[];
    draftWorkflows: unknown[];
  };
  deepStrictEqual(
    staff.draftConsumers.map(({ fieldId }) => fieldId),
    ["7K"],
  );
  deepStrictEqual(staff.draftWorkflows, []);
  const staffDiff = (await (
    await diff("2A", "6A", undefined, "staff")
  ).json()) as { warnings: unknown[] };
  deepStrictEqual(staffDiff.warnings, [{ fieldId: "7K", dependencyId: "7F" }]);
});
