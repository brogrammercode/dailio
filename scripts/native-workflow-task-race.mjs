import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { withVerifiedBusinessContext } from "../dist/platform/business-transaction.js";
import { ProtectedCommands } from "../dist/platform/protected-commands.js";
import {
  workflowTaskCommands,
  openWorkflowTask,
} from "../dist/workflow/tasks.js";

export async function workflowTaskRace(
  admin,
  one,
  two,
  barrierPool,
  waitForLock,
) {
  await admin.query(
    await readFile(
      new URL("./native-workflow-task-fixture.sql", import.meta.url),
      "utf8",
    ),
  );
  const opened = await withVerifiedBusinessContext(
    one,
    { businessId: "2A", actorId: "1P", caller: "workflow" },
    (tx) =>
      openWorkflowTask(tx, {
        runId: "3D",
        taskKey: "race",
        mode: "work",
        deadline: new Date(Date.now() + 60_000),
        excludeInitiator: true,
        eligible: ["1P", "1Q"],
      }),
  );
  const first = new ProtectedCommands(one, workflowTaskCommands);
  const second = new ProtectedCommands(two, workflowTaskCommands);
  const dispatch = (commands, userId, key) =>
    commands.dispatch(
      { userId, caller: "operator", active: true },
      "2A",
      "workflow.task.claim@1",
      key,
      { resourceId: opened.id, expectedVersion: 1, input: {} },
    );
  const barrier = await barrierPool.connect();
  let attempts;
  try {
    await barrier.query("BEGIN");
    await barrier.query(
      "SELECT pg_advisory_xact_lock(hashtextextended('op:directory:2A',0))",
    );
    attempts = Promise.allSettled([
      dispatch(first, "1P", "native-task-claim-key-a"),
      dispatch(second, "1Q", "native-task-claim-key-b"),
    ]);
    await waitForLock(admin, ["fixture-worker-one", "fixture-worker-two"]);
  } finally {
    await barrier.query("COMMIT");
    barrier.release();
  }
  const resolved = await attempts;
  assert.equal(
    resolved.filter((result) => result.status === "fulfilled").length,
    1,
  );
  assert.equal(
    resolved.find((result) => result.status === "rejected").reason.code,
    "VERSION_CONFLICT",
  );
  const saved = (
    await admin.query(
      "SELECT status,version FROM op.workflow_tasks WHERE id=$1",
      [opened.id],
    )
  ).rows[0];
  assert.deepEqual(saved, { status: "claimed", version: 2 });
  assert.equal(
    (
      await admin.query(
        "SELECT id FROM op.workflow_task_history WHERE task_id=$1",
        [opened.id],
      )
    ).rowCount,
    1,
  );
  console.log(
    "PASS P3-15: competing task claim commands commit one claimant and one audit entry",
  );
}
