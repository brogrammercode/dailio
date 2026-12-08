import { deepStrictEqual, equal, ok } from "node:assert/strict";
import { test } from "node:test";
import { configurationCommands } from "./command-catalogue.js";
import { configurationFixture } from "./definition-fixture.js";
import { seedRecordRuntime } from "./record-fixture.js";

test("record queries use stable ties and current field access while saved views remain private", async (t) => {
  let changeVisibility: (() => Promise<unknown>) | undefined;
  const { command, query } = await configurationFixture(
    t,
    configurationCommands,
    async (db) => {
      await seedRecordRuntime(db);
      await db.exec(`
CREATE TABLE op.custom_record_views (
  id text PRIMARY KEY,
  business_id text NOT NULL,
  module_id text NOT NULL,
  record_type_id text NOT NULL,
  actor_id text NOT NULL ,
  definition_revision integer NOT NULL,
  label text NOT NULL CHECK (char_length(label) BETWEEN 1 AND 120),
  criteria jsonb NOT NULL CHECK (jsonb_typeof(criteria)='object'),
  effect_id text NOT NULL UNIQUE,
  UNIQUE (business_id,record_type_id,actor_id,label),
  FOREIGN KEY (business_id,module_id,record_type_id) REFERENCES op.custom_record_types(business_id,module_id,id),
  FOREIGN KEY (business_id,module_id,definition_revision) REFERENCES op.module_publications(business_id,module_id,revision),
  FOREIGN KEY (business_id,actor_id,effect_id) REFERENCES op.directory_commands(business_id,actor_id,id)
    DEFERRABLE INITIALLY DEFERRED
);
CREATE INDEX op_records_type_created ON op.custom_records (business_id,record_type_id,created_at,id);
ALTER TABLE op.custom_record_views ENABLE ROW LEVEL SECURITY;
ALTER TABLE op.custom_record_views FORCE ROW LEVEL SECURITY;
CREATE POLICY custom_record_views_scope ON op.custom_record_views TO fixture_directory
  USING (business_id = nullif(current_setting('dailio.business_id', true), '')
         AND actor_id = nullif(current_setting('dailio.actor_id', true), ''))
  WITH CHECK (business_id = nullif(current_setting('dailio.business_id', true), '')
              AND actor_id = nullif(current_setting('dailio.actor_id', true), ''));
GRANT SELECT, INSERT ON op.custom_record_views TO fixture_directory;

      INSERT INTO op.custom_records (id,business_id,module_id,record_type_id,revision,values,created_by,created_at) VALUES
        ('19A','2A','6A','10A',1,'{"7A":"Alpha","7F":"4.1"}','1C','2026-12-08T00:00:00.123456Z'),
        ('19B','2A','6A','10A',1,'{"7A":"Beta","7F":"4.1"}','1A','2026-12-08T00:00:00.123456Z'),
        ('19C','2A','6A','10A',1,'{"7A":"Gamma","7F":"5"}','1C','2026-12-08T00:00:00.123456Z'),
        ('19D','2B','6B','10B',1,'{"7B":"Foreign"}','1B','2026-12-08T00:00:00.123456Z');
      INSERT INTO op.staff_role_permissions VALUES
        ('2A','4A','custom.records.list','custom-record-type',''),('2A','4A','custom.records.list','custom-record-type','7A'),
        ('2A','4A','custom.records.list','custom-record-type','7F'),
        ('2A','4A','custom.records.read','custom-record',''),('2A','4A','custom.records.read','custom-record','7A');
    `);
      changeVisibility = async () =>
        db.exec(`
      RESET ROLE;
      INSERT INTO op.authorization_versions VALUES ('26A','2A',clock_timestamp(),NULL);
      INSERT INTO op.authorization_rules VALUES
        ('2A','26A','custom.records.read','custom-record','','deny','{"kind":"compare","selector":"resourceOwnedByActor","operator":"equals","value":false}');
      SET ROLE fixture_directory;
    `);
    },
  );
  const criteria = {
    query: { columns: ["7A", "7F"], sort: "oldest" },
    limit: 1,
  };
  equal((await query("2A", "10A", criteria, null)).status, 401);
  equal((await query("2B", "10B", criteria)).status, 403);
  equal((await query("2A", "10B", criteria)).status, 403);
  equal(
    (await query("2A", "10A", { query: { columns: ["7C"] } }, "staff")).status,
    403,
  );
  equal(
    (
      await query("2A", "10A", {
        query: {
          filters: [{ fieldId: "7F", operator: "contains", value: "1" }],
        },
      })
    ).status,
    422,
  );

  const response = await query("2A", "10A", criteria);
  equal(response.status, 200);
  const first = (await response.json()) as { items: unknown[]; next: string };
  deepStrictEqual(first.items, [
    { id: "19A", values: { "7A": "Alpha", "7F": "4.1" } },
  ]);
  ok(first.next);
  equal(
    (await query("2A", "10A", { ...criteria, cursor: first.next }, "staff"))
      .status,
    422,
  );
  equal(
    (
      await query("2A", "10A", {
        ...criteria,
        cursor: "X" + first.next.slice(1),
      })
    ).status,
    422,
  );
  equal(
    (
      await query("2A", "10A", {
        query: { columns: ["7A"], sort: "oldest" },
        cursor: first.next,
      })
    ).status,
    422,
  );
  const second = (await (
    await query("2A", "10A", { ...criteria, cursor: first.next })
  ).json()) as { items: unknown[]; next: string };
  deepStrictEqual(second.items, [
    { id: "19B", values: { "7A": "Beta", "7F": "4.1" } },
  ]);
  const third = (await (
    await query("2A", "10A", { ...criteria, cursor: second.next })
  ).json()) as { items: unknown[]; next: null };
  deepStrictEqual(third.items, [
    { id: "19C", values: { "7A": "Gamma", "7F": "5" } },
  ]);
  equal(third.next, null);

  const staffInitial = (await (
    await query("2A", "10A", criteria, "staff")
  ).json()) as { items: unknown[]; next: string };
  deepStrictEqual(staffInitial.items, [
    { id: "19A", values: { "7A": "Alpha" } },
  ]);
  ok(staffInitial.next);
  await changeVisibility!();
  const staffNext = await (
    await query(
      "2A",
      "10A",
      { ...criteria, cursor: staffInitial.next },
      "staff",
    )
  ).json();
  deepStrictEqual(staffNext, {
    items: [{ id: "19C", values: { "7A": "Gamma" } }],
    next: null,
    definitionVersion: 1,
  });
  const hiddenFilter = {
    filters: [{ fieldId: "7F", operator: "equals", value: "4.10" }],
    columns: ["7A"],
  };
  deepStrictEqual(
    await (await query("2A", "10A", { query: hiddenFilter }, "staff")).json(),
    {
      items: [],
      next: null,
      definitionVersion: 1,
    },
  );
  const typed = await (
    await query("2A", "10A", {
      query: { ...hiddenFilter, search: { fields: ["7A"], text: "ALPH" } },
    })
  ).json();
  deepStrictEqual(typed, {
    items: [{ id: "19A", values: { "7A": "Alpha" } }],
    next: null,
    definitionVersion: 1,
  });

  const name = "custom-record.view.save";
  const key = "fixture-saved-view-key";
  const savedView = {
    resourceId: "10A",
    expectedVersion: 1,
    input: {
      label: "Alpha only",
      query: {
        columns: ["7A"],
        search: { fields: ["7A"], text: "alpha" },
        sort: "oldest",
      },
    },
  };
  equal((await command("2A", name, key, savedView, "staff")).status, 403);
  equal(
    (await command("2A", name, key, { ...savedView, expectedVersion: 2 }))
      .status,
    412,
  );
  const saved = await command("2A", name, key, savedView);
  equal(saved.status, 200);
  const view = (await saved.json()) as { id: string };
  deepStrictEqual(
    await (await command("2A", name, key, savedView)).json(),
    view,
  );
  equal((await command("2A", name, key + "-duplicate", savedView)).status, 409);
  equal((await query("2A", "10A", { viewId: view.id }, "staff")).status, 403);
  equal((await query("2B", "10B", { viewId: view.id })).status, 403);
  deepStrictEqual(
    await (await query("2A", "10A", { viewId: view.id })).json(),
    typed,
  );
});
