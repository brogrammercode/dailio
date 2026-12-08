import { seedRecordRuntime } from "./record-fixture.js";
import { deepStrictEqual, equal } from "node:assert/strict";
import { test } from "node:test";
import { withVerifiedBusinessContext } from "../platform/business-transaction.js";
import { configurationFixture } from "./definition-fixture.js";
import { configurationCommands } from "./command-catalogue.js";

test("active published types validate scoped values and stages before recording each unique value once", async (t) => {
  const { pool, command } = await configurationFixture(
    t,
    configurationCommands,
    seedRecordRuntime,
  );
  const name = "custom-record.create";
  const key = "fixture-create-record-key";
  const base = { resourceId: "10A", expectedVersion: 1 };
  const body = { ...base, input: { values: { "7A": "Q-1" } } };
  const create = (
    input: object,
    suffix: string,
    actor: "owner" | "staff" | null = "owner",
  ) => command("2A", name, key + suffix, { ...base, input }, actor);
  equal((await command("2A", name, key, body, null)).status, 401);
  equal(
    (await command("2A", name, key, { ...body, resourceId: "10B" })).status,
    403,
  );
  equal(
    (await command("2B", name, key, { ...body, resourceId: "10B" })).status,
    403,
  );
  equal(
    (await command("2A", name, key, { ...body, expectedVersion: 2 })).status,
    412,
  );
  equal(
    (await create({ values: { "7A": "Q-1", "7C": true } }, "-hidden", "staff"))
      .status,
    403,
  );
  equal(
    (
      await create(
        { values: { "7A": "Q-1" }, stageId: "14A" },
        "-stage",
        "staff",
      )
    ).status,
    403,
  );

  for (const [index, input] of [
    { values: {} },
    { values: { "7A": " ".repeat(257) + "x".repeat(257) } },
    { values: { "7A": "Q-1", "7C": "true" } },
    { values: { "7A": "Q-1", "7E": "2026-02-29" } },
    {
      values: {
        "7A": "Q-1",
        "7D": { currency: "INR", minorUnits: "9223372036854775808" },
      },
    },
    { values: { "7A": "Q-1", "7F": "1.01234567" } },
    { values: { "7A": "Q-1", "7G": "archived field" } },
    { values: { "7A": "Q-1", "7B": "foreign field" } },
    { values: { "7A": "Q-1", paymentStatus: "paid" } },
    { values: { "7A": "Q-1" }, stageId: "14B" },
    { values: { "7A": "Q-1" }, stageId: "14C" },
    { values: { "7A": "Q-1" }, attendanceStatus: "completed" },
  ].entries()) {
    equal(
      (await create(input, String(index))).status,
      422,
      JSON.stringify(input),
    );
  }
  const draft = await command(
    "2A",
    "configuration.module.create",
    key + "-draft",
    {
      input: { label: "Draft", recordTypeLabel: "Item", fields: [] },
    },
  );
  equal(draft.status, 200);
  const { recordTypeId } = (await draft.json()) as { recordTypeId: string };
  equal(
    (await command("2A", name, key, { ...body, resourceId: recordTypeId }))
      .status,
    403,
  );

  const first = await create(body.input, "-first", "staff");
  equal(first.status, 200);
  const original = (await first.json()) as { id: string; stageId: string };
  equal(original.stageId, "14A");
  deepStrictEqual(
    await (await create(body.input, "-first", "staff")).json(),
    original,
  );
  equal(
    (await create({ values: { "7A": "Q-2" } }, "-first", "staff")).status,
    409,
  );
  equal((await create(body.input, "-duplicate")).status, 409);

  const closed = {
    stageId: "14B",
    values: {
      "7A": "Q-2",
      "7D": { currency: "INR", minorUnits: "155" },
      "7E": "2028-02-29",
      "7F": "12.3000",
    },
  };
  const second = await create(closed, "-second");
  equal(second.status, 200);
  const committed = (await second.json()) as { id: string; stageId: string };
  equal(committed.stageId, "14B");
  equal(
    (
      await create(
        { ...closed, values: { ...closed.values, "7A": "Q-3", "7F": "12.3" } },
        "-normalized",
      )
    ).status,
    409,
  );
  const third = await create({ values: { "7A": "Q-3" } }, "-after-conflict");
  equal(third.status, 200);

  const ctx = { businessId: "2A", actorId: "1A", caller: "operator" as const };
  await withVerifiedBusinessContext(pool, ctx, async (tx) => {
    const records = await tx.query<{ values: object }>(
      "SELECT values FROM op.custom_records WHERE business_id=$1 AND id=$2",
      ["2A", committed.id],
    );
    deepStrictEqual(records.rows[0]?.values, {
      "7A": "Q-2",
      "7C": false,
      "7D": { currency: "INR", minorUnits: "155" },
      "7E": "2028-02-29",
      "7F": "12.3",
    });
    equal(
      (
        await tx.query(
          "SELECT id FROM op.custom_records WHERE business_id=$1",
          ["2A"],
        )
      ).rowCount,
      3,
    );
  });
});
