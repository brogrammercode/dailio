import { deepStrictEqual, equal, match, notEqual } from "node:assert/strict";
import { test } from "node:test";
import { withVerifiedBusinessContext } from "../platform/business-transaction.js";
import { configurationFixture } from "./definition-fixture.js";
import { configurationCommands } from "./command-catalogue.js";

test("blank module command creates one Business-scoped draft, type and stable field IDs", async (t) => {
  const { pool, command } = await configurationFixture(
    t,
    configurationCommands,
  );
  const name = "configuration.module.create";
  const key = "blank-module-creation-01";
  const draft = {
    input: {
      label: "Closing checks",
      recordTypeLabel: "Check",
      fields: [
        { label: "Complete", kind: "boolean" },
        { label: "Note", kind: "short-text" },
      ],
    },
  };
  equal((await command("2A", name, key, draft, null)).status, 401);
  equal((await command("2A", name, key, draft, "staff")).status, 403);
  equal((await command("2B", name, key, draft)).status, 403);
  equal(
    (
      await command("2A", name, key, {
        input: { ...draft.input, moduleId: "6B" },
      })
    ).status,
    422,
  );
  equal(
    (
      await command("2A", name, key, {
        input: { ...draft.input, fields: [{ label: "X", kind: "script" }] },
      })
    ).status,
    422,
  );
  equal(
    (
      await command("2A", name, key, {
        input: {
          ...draft.input,
          fields: Array(33).fill(draft.input.fields[0]),
        },
      })
    ).status,
    422,
  );

  const stageDraft = {
    input: {
      label: "Stock checks",
      recordTypeLabel: "Check",
      stages: ["Open", "Closed"],
      fields: [
        {
          label: "Count",
          kind: "integer",
          requiredIn: ["Closed"],
          defaultValue: "0",
          unique: true,
        },
      ],
    },
  };
  equal(
    (
      await command("2A", name, key + "-bad-stage", {
        input: { ...stageDraft.input, stages: ["Open"] },
      })
    ).status,
    422,
  );
  equal(
    (
      await command("2A", name, key + "-bad-default", {
        input: {
          ...stageDraft.input,
          fields: [{ label: "Count", kind: "integer", defaultValue: 1.5 }],
        },
      })
    ).status,
    422,
  );
  const staged = await command("2A", name, key + "-stages", stageDraft);
  equal(staged.status, 200);
  const configured = (await staged.json()) as {
    id: string;
    stages: { id: string; label: string }[];
    fields: { id: string }[];
  };
  deepStrictEqual(
    configured.stages.map(({ label }) => label),
    ["Open", "Closed"],
  );
  notEqual(configured.stages[0]?.id, configured.stages[1]?.id);
  const result = await command("2A", name, key, draft);
  equal(result.status, 200);
  const module = (await result.json()) as {
    id: string;
    recordTypeId: string;
    version: number;
    fields: { id: string; label: string; kind: string }[];
  };
  match(module.id, /^[0-9]+[A-Z]+$/u);
  notEqual(module.id, module.recordTypeId);
  equal(module.version, 1);
  deepStrictEqual(
    module.fields.map(({ label, kind }) => [label, kind]),
    [
      ["Complete", "boolean"],
      ["Note", "short-text"],
    ],
  );
  equal(
    new Set([
      module.id,
      module.recordTypeId,
      ...module.fields.map(({ id }) => id),
    ]).size,
    4,
  );
  deepStrictEqual(await (await command("2A", name, key, draft)).json(), module);
  equal(
    (
      await command("2A", name, key, {
        input: { ...draft.input, label: "Alternate" },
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
    const stored = await tx.query(
      `SELECT type.label, revision.change_kind, revision.changed_by FROM op.custom_record_types AS type
       JOIN op.module_revisions AS revision USING (business_id,module_id)
       WHERE type.business_id=$1 AND type.id=$2`,
      ["2A", module.recordTypeId],
    );
    deepStrictEqual(stored.rows, [
      { label: "Check", change_kind: "module_created", changed_by: "1A" },
    ]);
    equal(
      (
        await tx.query(
          "SELECT revision FROM op.module_publications WHERE business_id=$1 AND module_id=$2",
          ["2A", module.id],
        )
      ).rowCount,
      0,
    );
    equal(
      (
        await tx.query(
          "SELECT id FROM op.config_modules WHERE business_id=$1",
          ["2A"],
        )
      ).rowCount,
      3,
    );
    deepStrictEqual(
      (
        await tx.query(
          "SELECT fields -> $3::text AS rules FROM op.module_revisions WHERE business_id=$1 AND module_id=$2",
          ["2A", configured.id, configured.fields[0]?.id],
        )
      ).rows[0]?.rules,
      {
        label: "Count",
        archived: false,
        required: false,
        unique: true,
        requiredIn: [configured.stages[1]?.id],
        defaultValue: "0",
      },
    );
  });
});
