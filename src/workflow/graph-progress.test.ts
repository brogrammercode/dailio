import { deepStrictEqual, equal, ok, rejects } from "node:assert/strict";
import { test } from "node:test";
import { actor } from "../business/directory-fixture.js";
import { withVerifiedBusinessContext } from "../platform/business-transaction.js";
import {
  compileWorkflow,
  type WorkflowCatalogue,
} from "./definition-validator.js";
import {
  WorkflowAuthority,
  WorkflowAuthorityDenied,
} from "./workflow-authority.js";
import {
  loadFixtureWorkflowRecord,
  workflowFixture,
} from "./workflow-fixture.js";
import { WorkQueue, queuePermissions } from "./work-queue.js";

test("a pinned workflow checkpoints branch outcomes and parallel arrivals across claims and restarts", async (t) => {
  const event = "checks.opened@1";
  const parse = () => ({ value: "Pinned" });
  const catalog: WorkflowCatalogue = {
    events: new Map([
      [event, { state: "available", correlations: ["record"] }],
    ]),
    commands: new Map([
      [
        "record.edit@1",
        {
          allowedCallers: ["workflow"],
          designPermission: "workflow.compose.record",
          canFail: false,
          parse,
        },
      ],
      [
        "record.try@1",
        {
          allowedCallers: ["workflow"],
          designPermission: "workflow.compose.record",
          canFail: true,
          parse,
        },
      ],
    ]),
  };
  const cmd = (key: string, onSuccess: string) => ({
    kind: "command",
    key,
    onSuccess,
    commandId: "record.edit@1",
    input: {},
    fields: ["7A"],
  });
  const graph = compileWorkflow(
    {
      trigger: event,
      entry: "fork",
      nodes: [
        {
          kind: "fork",
          key: "fork",
          branches: ["left", "right"],
          join: "join",
        },
        {
          ...cmd("left", "join"),
          commandId: "record.try@1",
          onFailure: "backup",
        },
        cmd("right", "join"),
        cmd("backup", "join"),
        { kind: "join", key: "join", fork: "fork", next: "final" },
        cmd("final", "done"),
        { kind: "end", key: "done" },
      ],
    },
    catalog,
  );
  const pool = await workflowFixture(t, async (db) => {
    await db.query(
      "INSERT INTO op.workflow_graph_drafts(id,business_id,definition) VALUES ('35A','2A',$1::jsonb)",
      [JSON.stringify(graph)],
    );
    await db.exec(`
      INSERT INTO op.workflow_definition_versions VALUES ('5C','2A',clock_timestamp(),NULL,'35A');
      INSERT INTO op.staff_role_permissions VALUES ('2A','4A','records.edit','record','7A');
      INSERT INTO op.workflow_definition_steps VALUES
        ('2A','5C','left',NULL,'record.try@1',ARRAY['7A']),('2A','5C','right',NULL,'record.edit@1',ARRAY['7A']),
        ('2A','5C','backup',NULL,'record.edit@1',ARRAY['7A']),('2A','5C','final',NULL,'record.edit@1',ARRAY['7A']);
    `);
  });
  const operation = {
    permission: "records.edit",
    resourceKind: "record",
    requiresRecord: true,
    allowedCallers: ["workflow"] as const,
    loadRecord: loadFixtureWorkflowRecord,
  };
  const createEngine = () =>
    new WorkflowAuthority(
      pool,
      pool,
      new Map([
        ["record.edit@1", operation],
        ["record.try@1", operation],
      ]),
    );
  let engine = createEngine();
  let queue = new WorkQueue(pool, 300);
  const worker = actor("1B", "2A", [queuePermissions.claim], "workflow");
  const operator = { active: true, userId: "1A", caller: "operator" } as const;
  const req = {
    versionId: "5C",
    key: "graph-publication-start",
    targets: { left: "9A", right: "9B", backup: "9A", final: "9B" },
  };
  const fixtureContext = {
    businessId: "2A",
    actorId: "1A",
    caller: "operator" as const,
  };
  await withVerifiedBusinessContext(pool, fixtureContext, async (tx) => {
    await tx.query(
      "UPDATE op.module_activations SET disabled_at=clock_timestamp() WHERE business_id=$1 AND module_id=$2",
      ["2A", "6A"],
    );
  });
  await rejects(engine.start(operator, "2A", req), WorkflowAuthorityDenied);
  await withVerifiedBusinessContext(pool, fixtureContext, async (tx) => {
    await tx.query(
      "UPDATE op.module_activations SET disabled_at=NULL WHERE business_id=$1 AND module_id=$2",
      ["2A", "6A"],
    );
  });
  const run = await engine.start(operator, "2A", req);
  deepStrictEqual(await engine.start(operator, "2A", req), run);
  await rejects(engine.start(operator, "2B", req), WorkflowAuthorityDenied);
  const testContext = {
    businessId: "2A",
    actorId: "1B",
    caller: "workflow" as const,
  };

  const first = await queue.claim(worker, "2A");
  const second = await queue.claim(worker, "2A");
  ok(first && second);
  const left = first.occurrenceKey.endsWith(":left") ? first : second;
  const right = left === first ? second : first;
  equal(right.occurrenceKey, "graph-step:right");
  const step = (
    key: string,
    resourceId: string,
    commandId = "record.edit@1",
  ) => ({
    stepKey: key,
    resourceId,
    commandId,
    fields: ["7A"],
    input: { value: "Pinned" },
  });
  await rejects(
    engine.continueStep(
      worker,
      "2A",
      left,
      step("right", "9B"),
      async () => {},
    ),
    WorkflowAuthorityDenied,
  );
  await rejects(
    engine.continueStep(
      worker,
      "2A",
      left,
      { ...step("left", "9A", "record.try@1"), input: { value: "Changed" } },
      async () => {},
    ),
    WorkflowAuthorityDenied,
  );
  equal(await queue.claim(worker, "2A"), undefined);

  const result = await engine.continueStep(
    worker,
    "2A",
    left,
    step("left", "9A", "record.try@1"),
    async (tx, scope) => {
      await tx.query("INSERT INTO op.fixture_effects VALUES ($1,$2,$3)", [
        scope.effectId,
        tx.businessId,
        "9A",
      ]);
      return "failure";
    },
  );
  equal(result.status, "completed");
  equal(await queue.finish(worker, "2A", left, "completed"), true);
  engine = createEngine();
  queue = new WorkQueue(pool, 300);
  const backup = await queue.claim(worker, "2A");
  ok(backup);
  equal(backup.occurrenceKey, "graph-step:backup");
  await engine.continueStep(
    worker,
    "2A",
    backup,
    step("backup", "9A"),
    async (tx, scope) => {
      await tx.query("INSERT INTO op.fixture_effects VALUES ($1,$2,$3)", [
        scope.effectId,
        tx.businessId,
        "9A",
      ]);
    },
  );
  await queue.finish(worker, "2A", backup, "completed");
  equal(await queue.claim(worker, "2A"), undefined);

  await rejects(
    engine.continueStep(
      worker,
      "2A",
      right,
      step("right", "9B"),
      async (tx, scope) => {
        await tx.query("INSERT INTO op.fixture_effects VALUES ($1,$2,$3)", [
          scope.effectId,
          tx.businessId,
          "9B",
        ]);
        throw new Error("synthetic interrupted transaction");
      },
    ),
    /synthetic interrupted transaction/u,
  );
  await engine.continueStep(
    worker,
    "2A",
    right,
    step("right", "9B"),
    async (tx, scope) => {
      await tx.query("INSERT INTO op.fixture_effects VALUES ($1,$2,$3)", [
        scope.effectId,
        tx.businessId,
        "9B",
      ]);
    },
  );
  await queue.finish(worker, "2A", right, "completed");
  const final = await queue.claim(worker, "2A");
  ok(final);
  equal(final.occurrenceKey, "graph-step:final");
  await engine.continueStep(
    worker,
    "2A",
    final,
    step("final", "9B"),
    async (tx, scope) => {
      await tx.query("INSERT INTO op.fixture_effects VALUES ($1,$2,$3)", [
        scope.effectId,
        tx.businessId,
        "9B",
      ]);
    },
  );
  await withVerifiedBusinessContext(pool, testContext, async (tx) => {
    equal(
      (
        await tx.query(
          "SELECT id FROM op.workflow_runs WHERE id=$1 AND finished_at IS NOT NULL",
          [run.runId],
        )
      ).rowCount,
      1,
    );
    deepStrictEqual(
      (
        await tx.query(
          "SELECT node_key,outcome FROM op.workflow_graph_decisions WHERE run_id=$1 ORDER BY node_key",
          [run.runId],
        )
      ).rows,
      [
        { node_key: "backup", outcome: "success" },
        { node_key: "final", outcome: "success" },
        { node_key: "left", outcome: "failure" },
        { node_key: "right", outcome: "success" },
      ],
    );
    equal(
      (
        await tx.query(
          "SELECT id FROM op.fixture_effects WHERE business_id=$1",
          ["2A"],
        )
      ).rowCount,
      4,
    );
    await tx.query(
      "UPDATE op.workflow_jobs SET lease_until=clock_timestamp()-interval '1 second' WHERE id=$1",
      [final.id],
    );
  });
  const recovered = await queue.claim(worker, "2A");
  ok(recovered);
  equal(recovered.id, final.id);
  await rejects(
    engine.continueStep(
      worker,
      "2A",
      final,
      step("final", "9B"),
      async () => {},
    ),
    WorkflowAuthorityDenied,
  );
  equal(
    (
      await engine.continueStep(
        worker,
        "2A",
        recovered,
        step("final", "9B"),
        async () => {
          throw new Error("committed effect must not run");
        },
      )
    ).status,
    "already-completed",
  );
  equal(await queue.finish(worker, "2A", recovered, "completed"), true);
});
