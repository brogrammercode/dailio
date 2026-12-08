import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { withVerifiedBusinessContext } from "../dist/platform/business-transaction.js";
import { compileWorkflow } from "../dist/workflow/definition-validator.js";
import { startGraphProgress } from "../dist/workflow/graph-progress.js";
import {
  WorkflowEventIntake,
  workflowEventPermissions,
} from "../dist/workflow/workflow-event-intake.js";

export async function workflowWaitRace(admin, one, two, waitForLock) {
  await admin.query(
    await readFile(
      new URL("./native-workflow-wait-fixture.sql", import.meta.url),
      "utf8",
    ),
  );
  const eventId = "checks.verified@1";
  const events = new Map([
    [eventId, { state: "available", correlations: ["workflow"] }],
  ]);
  const graph = compileWorkflow(
    {
      trigger: eventId,
      entry: "wait",
      nodes: [
        {
          kind: "wait",
          key: "wait",
          eventId,
          correlation: "workflow",
          timeoutSeconds: 300,
          onMatch: "done",
          onTimeout: "review",
        },
        { kind: "end", key: "done" },
        { kind: "handoff", key: "review", queue: "operations-review" },
      ],
    },
    { events, commands: new Map() },
  );
  const context = { businessId: "2A", actorId: "1A", caller: "operator" };
  const worker = {
    actorId: "1B",
    businessId: "2A",
    caller: "workflow",
    active: true,
    effectivePermissions: new Set([workflowEventPermissions.receive]),
  };
  const intake = new WorkflowEventIntake(two, events);
  let entered, release;
  const opened = new Promise((resolve) => {
    entered = resolve;
  });
  const hold = new Promise((resolve) => {
    release = resolve;
  });
  const first = withVerifiedBusinessContext(one, context, async (tx) => {
    await startGraphProgress(tx, "3A", graph, {});
    entered();
    await hold;
  });
  void first.catch(() => release());
  await Promise.race([opened, first]);
  const received = {
    id: "60A",
    eventId,
    correlation: "workflow",
    correlationId: "3A",
    occurredAt: new Date(Date.now() - 1000),
  };
  const delivery = intake.receive(worker, "2A", received);
  void delivery.catch(() => {});
  try {
    await waitForLock(admin, ["fixture-worker-two"]);
  } finally {
    release();
    await first;
  }
  assert.deepEqual(await delivery, { status: "accepted" });
  assert.deepEqual(await intake.receive(worker, "2A", received), {
    status: "duplicate",
  });
  assert.deepEqual(
    await intake.receive(worker, "2A", {
      ...received,
      id: "60B",
      correlationId: "3C",
    }),
    { status: "accepted" },
  );
  await withVerifiedBusinessContext(one, context, (tx) =>
    startGraphProgress(tx, "3C", graph, {}),
  );
  assert.deepEqual(
    (
      await admin.query(
        "SELECT run_id,status,matched_event_id FROM op.workflow_waits ORDER BY run_id",
      )
    ).rows,
    [
      { run_id: "3A", status: "matched", matched_event_id: "60A" },
      { run_id: "3C", status: "matched", matched_event_id: "60B" },
    ],
  );
  assert.equal(
    (
      await admin.query(
        "SELECT id FROM op.workflow_runs WHERE finished_at IS NOT NULL",
      )
    ).rowCount,
    2,
  );
  console.log(
    "PASS P3-14: native workflow event and wait creation race in both arrival orders",
  );
}
