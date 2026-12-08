import { deepStrictEqual, equal, throws } from "node:assert/strict";
import { test } from "node:test";
import { configurationCommandCatalogue } from "../configuration/command-catalogue.js";
import { configurationFixture } from "../configuration/definition-fixture.js";
import { CommandFailure, objectInput } from "../platform/protected-commands.js";
import {
  checkAutomaticRecursion,
  compileWorkflow,
  type BuilderCommand,
  type WorkflowCatalogue,
} from "./definition-validator.js";

const startEvent = "directory.person.created@1";
const nextEvent = "tasks.opened@1";
const settledEvent = "tasks.settled@2";
const command: BuilderCommand = {
  allowedCallers: ["workflow"],
  designPermission: "configuration.tasks.compose",
  canFail: true,
  parse(raw) {
    if (Object.keys(objectInput(raw)).length)
      throw new CommandFailure(422, "VALIDATION_FAILED");
    return {};
  },
};
const catalogue: WorkflowCatalogue = {
  events: new Map([
    [startEvent, { state: "available", correlations: ["record"] }],
    [nextEvent, { state: "available", correlations: ["workflow"] }],
    [settledEvent, { state: "available", correlations: ["record"] }],
    ["tasks.legacy@1", { state: "retired", correlations: ["record"] }],
    ["internal.retry@1", { state: "internal", correlations: ["workflow"] }],
  ]),
  commands: new Map([
    ["tasks.open@1", { ...command, opens: ["task"], emits: [nextEvent] }],
    ["tasks.close@1", { ...command, closes: ["task"] }],
    ["tasks.reopen@1", { ...command, opens: ["task"], emits: [startEvent] }],
    ["tasks.manual@1", { ...command, allowedCallers: ["operator"] }],
  ]),
};

const open = {
  kind: "command",
  key: "begin",
  commandId: "tasks.open@1",
  binding: "task",
  input: {},
  fields: ["7A"],
  onSuccess: "wait",
  onFailure: "done",
};
const wait = {
  kind: "wait",
  key: "wait",
  eventId: settledEvent,
  correlation: "record",
  binding: "task",
  timeoutSeconds: 300,
  onMatch: "close",
  onTimeout: "review",
};
const close = {
  kind: "command",
  key: "close",
  commandId: "tasks.close@1",
  binding: "task",
  input: {},
  onSuccess: "done",
  onFailure: "review",
};
const end = { kind: "end", key: "done" };
const review = { kind: "handoff", key: "review", queue: "operations-review" };
const valid = {
  trigger: startEvent,
  entry: "begin",
  nodes: [open, wait, close, end, review],
};

test("workflow graph validates compatible versions and explicit resolution on each path", () => {
  const compiled = compileWorkflow(valid, catalogue);
  deepStrictEqual(compiled.emits, [nextEvent]);
  for (const trigger of [
    "tasks.settled@1",
    "tasks.legacy@1",
    "internal.retry@1",
  ]) {
    throws(() => compileWorkflow({ ...valid, trigger }, catalogue), {
      code: "WORKFLOW_EVENT_UNAVAILABLE",
    });
  }
  throws(
    () =>
      compileWorkflow(
        {
          ...valid,
          nodes: [open, { ...wait, onTimeout: "done" }, close, end, review],
        },
        catalogue,
      ),
    { code: "WORKFLOW_OBLIGATION_OPEN" },
  );
  throws(
    () =>
      compileWorkflow(
        {
          ...valid,
          nodes: [open, wait, { ...close, binding: "another" }, end, review],
        },
        catalogue,
      ),
    { code: "WORKFLOW_OBLIGATION_OPEN" },
  );
  throws(
    () =>
      compileWorkflow(
        {
          ...valid,
          nodes: [open, { ...wait, onTimeout: "begin" }, close, end, review],
        },
        catalogue,
      ),
    { code: "WORKFLOW_GRAPH_CYCLE" },
  );
  throws(
    () =>
      compileWorkflow(
        {
          ...valid,
          nodes: [
            { ...open, commandId: "tasks.manual@1" },
            wait,
            close,
            end,
            review,
          ],
        },
        catalogue,
      ),
    { code: "WORKFLOW_COMMAND_UNAVAILABLE" },
  );
  throws(() =>
    compileWorkflow(
      {
        ...valid,
        nodes: [open, { ...wait, correlation: "workflow" }, close, end, review],
      },
      catalogue,
    ),
  );
  throws(() =>
    compileWorkflow(
      {
        ...valid,
        nodes: [
          { ...open, input: { businessId: "2B" } },
          wait,
          close,
          end,
          review,
        ],
      },
      catalogue,
    ),
  );
  const recursive = compileWorkflow(
    {
      ...valid,
      nodes: [
        { ...open, commandId: "tasks.reopen@1" },
        wait,
        close,
        end,
        review,
      ],
    },
    catalogue,
  );
  throws(() => checkAutomaticRecursion(recursive, []), {
    code: "WORKFLOW_EVENT_RECURSION",
  });
  throws(
    () =>
      checkAutomaticRecursion(compiled, [
        { trigger: nextEvent, emits: [startEvent] },
      ]),
    { code: "WORKFLOW_EVENT_RECURSION" },
  );
});

test("workflow authoring binds inspected drafts to the Business and rejects recursive published subscribers", async (t) => {
  const { command: invoke } = await configurationFixture(
    t,
    configurationCommandCatalogue(catalogue),
    async (db) => {
      await db.exec(`
      CREATE TABLE op.workflow_graph_drafts(id text PRIMARY KEY,business_id text,module_id text,module_revision integer,
        author_id text,effect_id text UNIQUE,label text,trigger_key text,emitted_keys text[],definition jsonb,field_ids text[]);
      CREATE TABLE op.workflow_definition_versions(id text,business_id text,graph_draft_id text,published_at timestamptz,superseded_at timestamptz);
      INSERT INTO op.workflow_graph_drafts (id,business_id,trigger_key,emitted_keys) VALUES
        ('31A','2B','tasks.opened@1',ARRAY['directory.person.created@1']),
        ('31B','2A','tasks.opened@1',ARRAY['directory.person.created@1']);
      INSERT INTO op.workflow_definition_versions VALUES ('32A','2B','31A',clock_timestamp(),NULL),
        ('32B','2A','31B',clock_timestamp(),NULL);
      INSERT INTO op.staff_role_permissions VALUES ('2A','4A','configuration.workflows.edit-draft','module','');
      GRANT SELECT ON op.workflow_definition_versions,op.workflow_graph_drafts TO fixture_directory;
      GRANT INSERT ON op.workflow_graph_drafts TO fixture_directory;
      ALTER TABLE op.workflow_definition_versions ENABLE ROW LEVEL SECURITY;
      ALTER TABLE op.workflow_definition_versions FORCE ROW LEVEL SECURITY;
      CREATE POLICY fixture_workflow ON op.workflow_definition_versions TO fixture_directory
        USING (business_id=current_setting('dailio.business_id',true));
      ALTER TABLE op.workflow_graph_drafts ENABLE ROW LEVEL SECURITY;
      ALTER TABLE op.workflow_graph_drafts FORCE ROW LEVEL SECURITY;
      CREATE POLICY fixture_graph ON op.workflow_graph_drafts TO fixture_directory
        USING (business_id=current_setting('dailio.business_id',true))
        WITH CHECK (business_id=current_setting('dailio.business_id',true) AND author_id=current_setting('dailio.actor_id',true));
    `);
    },
  );
  const name = "configuration.workflow.draft";
  const body = {
    resourceId: "6A",
    expectedVersion: 1,
    input: { label: "Review", definition: valid },
  };
  equal(
    (await invoke("2A", name, "workflow-draft-unauth", body, null)).status,
    401,
  );
  equal(
    (await invoke("2A", name, "workflow-draft-staff-01", body, "staff")).status,
    403,
  );
  equal(
    (
      await invoke("2A", name, "workflow-draft-foreign", {
        ...body,
        resourceId: "6B",
      })
    ).status,
    403,
  );
  equal(
    (
      await invoke("2A", name, "workflow-draft-conflict", {
        ...body,
        expectedVersion: 2,
      })
    ).status,
    412,
  );
  const recursive = await invoke("2A", name, "workflow-draft-recursion", body);
  equal(
    ((await recursive.json()) as { code: string }).code,
    "WORKFLOW_EVENT_RECURSION",
  );
  const safe = {
    ...body,
    input: { ...body.input, definition: { ...valid, trigger: settledEvent } },
  };
  const saved = await invoke("2A", name, "workflow-draft-save-01", safe);
  equal(saved.status, 200);
  const response = await saved.json();
  deepStrictEqual(
    await (await invoke("2A", name, "workflow-draft-save-01", safe)).json(),
    response,
  );
  equal(
    (
      await invoke("2A", name, "workflow-draft-save-01", {
        ...safe,
        input: { ...safe.input, label: "New" },
      })
    ).status,
    409,
  );
  const foreignField = {
    ...safe,
    input: {
      ...safe.input,
      definition: {
        ...valid,
        trigger: settledEvent,
        nodes: [{ ...open, fields: ["7B"] }, wait, close, end, review],
      },
    },
  };
  equal(
    (await invoke("2A", name, "workflow-draft-field-01", foreignField)).status,
    422,
  );
});
