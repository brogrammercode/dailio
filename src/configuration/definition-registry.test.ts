import { deepStrictEqual, equal, rejects } from "node:assert/strict";
import { test } from "node:test";
import { withVerifiedBusinessContext } from "../platform/business-transaction.js";
import { configurationFixture } from "./definition-fixture.js";
import { definitionCommands } from "./definition-commands.js";
import { readPublishedFields } from "./definition-registry.js";

test("authorized rename and archive append revisions while pinned published records retain their original fields", async (t) => {
  const { pool, command } = await configurationFixture(t, definitionCommands);
  const rename = "configuration.field.rename";
  const archive = "configuration.field.archive";
  const original = {
    resourceId: "6A",
    expectedVersion: 1,
    input: { fieldId: "7A", label: "Updated" },
  };
  const key = "fixture-definition-key-01";
  equal((await command("2A", rename, key, original, null)).status, 401);
  equal(
    (await command("2B", rename, key, { ...original, resourceId: "6B" }))
      .status,
    403,
  );
  equal(
    (await command("2A", rename, key, { ...original, resourceId: "6B" }))
      .status,
    403,
  );
  equal(
    (
      await command("2A", rename, key, {
        ...original,
        input: { ...original.input, fieldId: "7B" },
      })
    ).status,
    403,
  );
  equal(
    (
      await command(
        "2A",
        rename,
        key,
        { ...original, input: { ...original.input, fieldId: "7C" } },
        "staff",
      )
    ).status,
    403,
  );
  equal(
    (
      await command(
        "2A",
        archive,
        key,
        { ...original, input: { fieldId: "7A" } },
        "staff",
      )
    ).status,
    403,
  );
  equal(
    (
      await command("2A", rename, key, {
        ...original,
        input: { ...original.input, label: "" },
      })
    ).status,
    422,
  );
  const response = await command("2A", rename, key, original, "staff");
  equal(response.status, 200);
  deepStrictEqual(await response.json(), {
    id: "6A",
    version: 2,
    fieldId: "7A",
  });
  const archived = {
    ...original,
    expectedVersion: 2,
    input: { fieldId: "7A" },
  };
  equal(
    (await command("2A", archive, key, { ...archived, expectedVersion: 1 }))
      .status,
    412,
  );
  const archiveResult = await command("2A", archive, key, archived);
  equal(archiveResult.status, 200);
  deepStrictEqual(await archiveResult.json(), {
    id: "6A",
    version: 3,
    fieldId: "7A",
  });
  const replay = await command("2A", rename, key, original, "staff");
  equal(replay.status, 200);
  deepStrictEqual(await replay.json(), { id: "6A", version: 2, fieldId: "7A" });
  equal(
    (
      await command(
        "2A",
        rename,
        key,
        { ...original, input: { ...original.input, label: "Different" } },
        "staff",
      )
    ).status,
    409,
  );
  equal(
    (
      await command("2A", archive, key + "-second", {
        ...archived,
        expectedVersion: 3,
      })
    ).status,
    409,
  );

  const context = {
    businessId: "2A",
    actorId: "1A",
    caller: "operator" as const,
  };
  await withVerifiedBusinessContext(pool, context, async (tx) => {
    deepStrictEqual(
      (
        await tx.query(
          `
      SELECT revision, changed_by, fields->'7A' AS field FROM op.module_revisions
      WHERE business_id=$1 AND module_id=$2 ORDER BY revision
    `,
          ["2A", "6A"],
        )
      ).rows,
      [
        {
          revision: 1,
          changed_by: null,
          field: { label: "Original", archived: false },
        },
        {
          revision: 2,
          changed_by: "1C",
          field: { label: "Updated", archived: false },
        },
        {
          revision: 3,
          changed_by: "1A",
          field: { label: "Updated", archived: true },
        },
      ],
    );
    const pinned = (
      await tx.query<{ module_id: string; revision: number; values: object }>(
        "SELECT module_id, revision, values FROM op.fixture_custom_records WHERE business_id=$1 AND id=$2",
        ["2A", "9A"],
      )
    ).rows[0]!;
    deepStrictEqual(pinned.values, { "7A": "Retained value" });
    deepStrictEqual(
      await readPublishedFields(tx, pinned.module_id, pinned.revision),
      [
        {
          field_id: "7A",
          label: "Original",
          kind: "short-text",
          archived: false,
        },
        { field_id: "7C", label: "Complete", kind: "boolean", archived: false },
      ],
    );
    deepStrictEqual(await readPublishedFields(tx, "6A", 3), []);
    deepStrictEqual(await readPublishedFields(tx, "6B", 1), []);
  });
  await rejects(
    withVerifiedBusinessContext(pool, context, (tx) =>
      tx.query(
        "UPDATE op.module_revisions SET label='overwrite' WHERE business_id='2A'",
      ),
    ),
    { code: "42501" },
  );
  await rejects(
    withVerifiedBusinessContext(pool, context, (tx) =>
      tx.query("INSERT INTO op.module_publications VALUES ('2A','6A',3)"),
    ),
    { code: "42501" },
  );
});
