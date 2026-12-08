import { deepStrictEqual, equal, rejects } from "node:assert/strict";
import { test } from "node:test";
import { withVerifiedBusinessContext } from "../platform/business-transaction.js";
import { configurationFixture } from "./definition-fixture.js";
import { configurationCommands } from "./command-catalogue.js";
import { seedRecordRuntime } from "./record-fixture.js";

test("relationships keep one scoped historical link, enforce cardinality, and authorize both ends on read", async (t) => {
  const { pool, command, incoming } = await configurationFixture(
    t,
    configurationCommands,
    async (db) => {
      await seedRecordRuntime(db);
      await db.exec(`
      INSERT INTO op.config_modules VALUES ('6C','2A');
      INSERT INTO op.custom_record_types VALUES ('10C','2A','6C','Another type');
      INSERT INTO op.module_revisions (business_id,module_id,revision,label,created_by,fields)
        VALUES ('2A','6C',1,'Another module','1A','{}');
      INSERT INTO op.module_publications VALUES ('2A','6C',1);
      INSERT INTO op.module_fields VALUES
        ('7H','2A','6A','10A','relationship'),('7I','2A','6A','10A','relationship'),('7J','2A','6A','10A','relationship');
      INSERT INTO op.module_relationships VALUES
        ('7H','2A','6A','10A','10A','one-to-many'),
        ('7I','2A','6A','10A','10A','many-to-many'),
        ('7J','2A','6A','10A','10A','one-to-one');
      UPDATE op.module_revisions SET fields=fields || '{
        "7H":{"label":"Downstream","archived":false,"required":false},
        "7I":{"label":"Shared","archived":false,"required":false},
        "7J":{"label":"Partner","archived":false,"required":false}}'
        WHERE business_id='2A' AND module_id='6A';
      INSERT INTO op.custom_records (id,business_id,module_id,record_type_id,revision,values,created_by) VALUES
        ('19A','2A','6A','10A',1,'{}','1A'),('19B','2A','6A','10A',1,'{}','1A'),
        ('19C','2B','6B','10B',1,'{}','1B'),('19D','2A','6C','10C',1,'{}','1A'),('19E','2A','6A','10A',1,'{}','1C');
      INSERT INTO op.staff_role_permissions VALUES
        ('2A','4A','custom.records.create','custom-record-type','7H'),('2A','4A','custom.records.create','custom-record-type','7I'),
        ('2A','4A','custom.records.read','custom-record',''),
        ('2A','4A','custom.records.read','custom-record','7I');
      INSERT INTO op.authorization_versions VALUES ('26A','2A',clock_timestamp(),NULL);
      INSERT INTO op.authorization_rules VALUES
        ('2A','26A','custom.records.read','custom-record','','deny','{"kind":"compare","selector":"resourceOwnedByActor","operator":"equals","value":false}');
    `);
    },
  );
  const name = "custom-record.create";
  const create = (
    key: string,
    values: object,
    actor: "staff" | "owner" = "owner",
  ) =>
    command(
      "2A",
      name,
      `fixture-relationship-${key}`,
      { resourceId: "10A", expectedVersion: 1, input: { values } },
      actor,
    );
  equal(
    (await create("foreign", { "7A": "first", "7H": ["19C"] })).status,
    403,
  );
  equal(
    (await create("incorrect-type", { "7A": "first", "7H": ["19D"] })).status,
    403,
  );
  equal(
    (await create("hidden-target", { "7A": "first", "7H": ["19A"] }, "staff"))
      .status,
    403,
  );
  equal(
    (await create("duplicate", { "7A": "first", "7H": ["19A", "19A"] })).status,
    422,
  );
  equal(
    (await create("single-only", { "7A": "first", "7J": ["19A", "19B"] }))
      .status,
    422,
  );

  const original = await create("original", {
    "7A": "first",
    "7H": ["19A", "19B"],
    "7I": ["19A"],
    "7J": ["19B"],
  });
  equal(original.status, 200);
  const source = (await original.json()) as { id: string };
  deepStrictEqual(
    await (
      await create("original", {
        "7A": "first",
        "7H": ["19B", "19A"],
        "7I": ["19A"],
        "7J": ["19B"],
      })
    ).json(),
    source,
  );
  equal((await create("taken", { "7A": "second", "7H": ["19A"] })).status, 409);
  equal(
    (await create("partner-taken", { "7A": "second", "7J": ["19B"] })).status,
    409,
  );
  const shared = await create("shared", { "7A": "second", "7I": ["19A"] });
  equal(shared.status, 200);
  const another = (await shared.json()) as { id: string };

  equal((await incoming("2A", "19A", null)).status, 401);
  equal((await incoming("2A", "19C")).status, 403);
  equal((await incoming("2B", "19C")).status, 403);
  equal((await incoming("2A", "19A", "staff")).status, 403);
  const reverse = await incoming("2A", "19A");
  equal(reverse.status, 200);
  const result = (await reverse.json()) as {
    items: { sourceRecordId: string; fieldId: string }[];
    next: string | null;
  };
  equal(result.next, null);
  deepStrictEqual(
    result.items.map((entry) => [entry.sourceRecordId, entry.fieldId]).sort(),
    [
      [source.id, "7H"],
      [source.id, "7I"],
      [another.id, "7I"],
    ].sort(),
  );

  const staffLink = await create(
    "staff-visible-link",
    { "7A": "staff", "7H": ["19E"], "7I": ["19E"] },
    "staff",
  );
  equal(staffLink.status, 200);
  const staffSource = (await staffLink.json()) as { id: string };
  equal(
    (await create("owner-hidden-source", { "7A": "private", "7I": ["19E"] }))
      .status,
    200,
  );
  const filtered = await incoming("2A", "19E", "staff");
  equal(filtered.status, 200);
  const staffView = (await filtered.json()) as {
    items: { sourceRecordId: string; fieldId: string }[];
  };
  deepStrictEqual(
    staffView.items.map(({ sourceRecordId, fieldId }) => [
      sourceRecordId,
      fieldId,
    ]),
    [[staffSource.id, "7I"]],
  );

  const relation = "configuration.relationship.add";
  const definition = {
    resourceId: "6A",
    expectedVersion: 1,
    input: {
      sourceTypeId: "10A",
      targetTypeId: "10C",
      label: "Another",
      cardinality: "one-to-many",
      required: false,
    },
  };
  equal(
    (
      await command(
        "2A",
        relation,
        "fixture-relation-author",
        definition,
        "staff",
      )
    ).status,
    403,
  );
  equal(
    (
      await command("2A", relation, "fixture-relation-author", {
        ...definition,
        input: { ...definition.input, targetTypeId: "10B" },
      })
    ).status,
    403,
  );
  const draft = await command(
    "2A",
    relation,
    "fixture-relation-author",
    definition,
  );
  equal(draft.status, 200);
  const authored = (await draft.json()) as { fieldId: string };
  equal(
    (await command("2A", relation, "fixture-relation-stale", definition))
      .status,
    412,
  );
  equal(
    (
      await create("draft-hidden", {
        "7A": "third",
        [authored.fieldId]: ["19D"],
      })
    ).status,
    422,
  );
  equal(
    (
      await command(
        "2A",
        "configuration.field.archive",
        "fixture-relation-archive",
        {
          resourceId: "6A",
          expectedVersion: 2,
          input: { fieldId: "7H" },
        },
      )
    ).status,
    200,
  );
  deepStrictEqual(await (await incoming("2A", "19A")).json(), result);
  await rejects(
    withVerifiedBusinessContext(
      pool,
      { businessId: "2A", actorId: "1A", caller: "operator" },
      (tx) =>
        tx.query(
          "UPDATE op.custom_record_links SET target_record_id='19B' WHERE business_id='2A'",
        ),
    ),
    { code: "42501" },
  );
});
