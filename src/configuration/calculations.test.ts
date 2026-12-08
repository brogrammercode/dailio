import { deepStrictEqual, equal, rejects, throws } from "node:assert/strict";
import { test } from "node:test";
import {
  calculate,
  inferCalculationType,
  parseCalculation,
  type CalculationSource,
} from "./calculations.js";
import { configurationCommands } from "./command-catalogue.js";
import { configurationFixture } from "./definition-fixture.js";
import { seedRecordRuntime } from "./record-fixture.js";

const literal = (type: string, value: string | boolean) => ({
  kind: "literal",
  type,
  value,
});
const field = (id: string) => ({ kind: "field", id });
const binary = (operation: string, left: object, right: object) => ({
  kind: "binary",
  operation,
  left,
  right,
});
const empty: CalculationSource = {
  async canRead() {
    return true;
  },
  async field() {
    return undefined;
  },
  async related() {
    return [];
  },
};
const result = (value: string) => ({
  status: "value",
  result: { type: "decimal", value },
});

test("calculations use exact values, explicit missing outcomes, and bounded traversal", async () => {
  const run = (shape: unknown, source = empty) =>
    calculate("7A", new Map([["7A", parseCalculation(shape)]]), source);
  deepStrictEqual(
    await run(
      binary("add", literal("decimal", "0.1"), literal("decimal", "0.2")),
    ),
    result("0.3"),
  );
  deepStrictEqual(
    await run(
      binary(
        "days-between",
        literal("date", "2028-02-28"),
        literal("date", "2028-03-01"),
      ),
    ),
    result("2"),
  );
  deepStrictEqual(
    await run(
      binary("divide", literal("decimal", "1"), literal("decimal", "3")),
    ),
    { status: "invalid" },
  );
  deepStrictEqual(
    await run({
      kind: "if",
      condition: literal("boolean", false),
      yes: field("7B"),
      no: literal("decimal", "0"),
    }),
    result("0"),
  );
  deepStrictEqual(
    await run(binary("add", field("7B"), literal("decimal", "1"))),
    { status: "missing" },
  );
  deepStrictEqual(
    await run({
      kind: "aggregate",
      operation: "sum",
      relationshipId: "7B",
      fieldId: "7C",
    }),
    { status: "missing" },
  );
  deepStrictEqual(
    await run(
      { kind: "aggregate", operation: "count", relationshipId: "7B" },
      {
        ...empty,
        async related() {
          return Array.from({ length: 33 }, () => ({
            type: "decimal" as const,
            value: "1",
          }));
        },
      },
    ),
    { status: "limit" },
  );
  deepStrictEqual(
    await calculate(
      "7A",
      new Map([
        ["7A", parseCalculation(field("7B"))],
        ["7B", parseCalculation(field("7A"))],
      ]),
      empty,
    ),
    { status: "invalid" },
  );
  await rejects(
    inferCalculationType(
      parseCalculation(
        binary("add", literal("date", "2028-02-28"), literal("decimal", "1")),
      ),
      {
        async field() {
          return undefined;
        },
        async related() {
          return undefined;
        },
      },
    ),
  );
  let deep: object = literal("decimal", "0");
  for (let index = 0; index < 9; index++)
    deep = binary("add", deep, literal("decimal", "1"));
  throws(() => parseCalculation(deep));
});

test("calculation HTTP reads a pinned snapshot and includes only authorized related values", async (t) => {
  const { command, calculation } = await configurationFixture(
    t,
    configurationCommands,
    async (db) => {
      await seedRecordRuntime(db);
      const count = {
        kind: "aggregate",
        operation: "count",
        relationshipId: "7H",
      };
      const sum = {
        kind: "aggregate",
        operation: "sum",
        relationshipId: "7H",
        fieldId: "7F",
      };
      const local = { kind: "field", id: "7F" };
      const rules = Object.fromEntries(
        [
          ["7K", count],
          ["7L", sum],
          ["7M", local],
        ].map(([id, expression]) => [
          String(id),
          {
            label: String(id),
            archived: false,
            expression,
            resultType: "decimal",
          },
        ]),
      );
      await db.exec(`
      INSERT INTO op.module_fields VALUES
        ('7H','2A','6A','10A','relationship'),('7K','2A','6A','10A','calculated'),
        ('7L','2A','6A','10A','calculated'),('7M','2A','6A','10A','calculated');
      INSERT INTO op.module_relationships VALUES ('7H','2A','6A','10A','10A','many-to-many');
      INSERT INTO op.custom_records (id,business_id,module_id,record_type_id,revision,values,created_by) VALUES
        ('19A','2A','6A','10A',1,'{"7F":"11"}','1C'),('19B','2A','6A','10A',1,'{"7F":"2.5"}','1C'),
        ('19C','2A','6A','10A',1,'{"7F":"7"}','1A'),('19D','2B','6B','10B',1,'{}','1B');
      INSERT INTO op.custom_record_links (id,business_id,module_id,source_type_id,source_record_id,source_revision,
        field_id,target_type_id,target_record_id,cardinality) VALUES
        ('29A','2A','6A','10A','19A',1,'7H','10A','19B','many-to-many'),
        ('29B','2A','6A','10A','19A',1,'7H','10A','19C','many-to-many');
      INSERT INTO op.staff_role_permissions VALUES
        ('2A','4A','custom.records.read','custom-record',''),('2A','4A','custom.records.read','custom-record','7H'),
        ('2A','4A','custom.records.read','custom-record','7K'),('2A','4A','custom.records.read','custom-record','7L'),
        ('2A','4A','custom.records.read','custom-record','7M');
      INSERT INTO op.authorization_versions VALUES ('26A','2A',clock_timestamp(),NULL);
      INSERT INTO op.authorization_rules VALUES
        ('2A','26A','custom.records.read','custom-record','','deny','{"kind":"compare","selector":"resourceOwnedByActor","operator":"equals","value":false}');
    `);
      await db.query(
        "UPDATE op.module_revisions SET fields=fields || $1::jsonb WHERE business_id='2A' AND module_id='6A'",
        [
          JSON.stringify({
            ...rules,
            "7H": { label: "Related", archived: false },
          }),
        ],
      );
    },
  );
  equal((await calculation("2A", "19A", "7K", null)).status, 401);
  equal((await calculation("2A", "19D", "7K")).status, 403);
  equal((await calculation("2B", "19D", "7K")).status, 403);
  equal((await calculation("2A", "19A", "7F", "staff")).status, 403);
  deepStrictEqual(
    await (await calculation("2A", "19A", "7K")).json(),
    result("2"),
  );
  deepStrictEqual(
    await (await calculation("2A", "19A", "7K", "staff")).json(),
    result("1"),
  );
  deepStrictEqual(
    await (await calculation("2A", "19A", "7L")).json(),
    result("9.5"),
  );
  deepStrictEqual(
    await (await calculation("2A", "19A", "7L", "staff")).json(),
    { status: "missing" },
  );
  deepStrictEqual(
    await (await calculation("2A", "19A", "7M", "staff")).json(),
    { status: "missing" },
  );

  const commandName = "configuration.calculation.add";
  const key = "fixture-calculation-config";
  const settings = {
    resourceId: "6A",
    expectedVersion: 1,
    input: {
      recordTypeId: "10A",
      label: "Projected",
      expression: binary("add", field("7L"), literal("decimal", "0.5")),
    },
  };
  equal((await command("2A", commandName, key, settings, "staff")).status, 403);
  equal(
    (
      await command("2A", commandName, key, {
        ...settings,
        input: { ...settings.input, expression: field("7B") },
      })
    ).status,
    422,
  );
  equal(
    (
      await command("2A", commandName, key, {
        ...settings,
        input: { ...settings.input, expression: field("7C") },
      })
    ).status,
    200,
  );
  equal(
    (await command("2A", commandName, key + "-stale", settings)).status,
    412,
  );
  const success = await command("2A", commandName, key + "-new", {
    ...settings,
    expectedVersion: 2,
  });
  equal(success.status, 200);
  const authored = (await success.json()) as {
    fieldId: string;
    resultType: string;
  };
  equal(authored.resultType, "decimal");
  deepStrictEqual(
    await (
      await command("2A", commandName, key + "-new", {
        ...settings,
        expectedVersion: 2,
      })
    ).json(),
    authored,
  );
  equal((await calculation("2A", "19A", authored.fieldId)).status, 403);
});
