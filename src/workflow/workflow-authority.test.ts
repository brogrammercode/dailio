import { deepStrictEqual, equal, ok, rejects } from "node:assert/strict";
import { test } from "node:test";
import {
  actor,
  businessA as a,
  businessB as b,
} from "../business/directory-fixture.js";
import {
  workflowFixture,
  loadFixtureWorkflowRecord as loadRecord,
} from "./workflow-fixture.js";
import {
  CommandFailure,
  objectInput,
  ProtectedCommands,
} from "../platform/protected-commands.js";
import { BusinessAccessDenied } from "../platform/business-access.js";
import { WorkQueue, queuePermissions } from "./work-queue.js";
import {
  WorkflowAuthority,
  WorkflowAuthorityDenied,
  WorkflowStartConflict,
} from "./workflow-authority.js";

test("only declared, pinned workflow scopes survive starter revocation, with live claim and record checks", async (t) => {
  const pool = await workflowFixture(t);
  const workflows = new WorkflowAuthority(
    pool,
    pool,
    new Map([
      [
        "record.edit@1",
        {
          permission: "records.edit",
          resourceKind: "record",
          requiresRecord: true,
          allowedCallers: ["workflow"],
          loadRecord,
        },
      ],
    ]),
  );
  const principal = { userId: "1A", caller: "operator", active: true } as const;
  const input = {
    versionId: "5A",
    key: "root-workflow-scope-key",
    targets: { root: "9A", child: "9B" },
  } as const;
  const queue = new WorkQueue(pool, 300);
  const enqueue = actor("1A", a, [queuePermissions.enqueue]);
  const worker = actor("1B", a, [queuePermissions.claim], "workflow");
  const workerB = actor("1B", b, [queuePermissions.claim], "workflow");

  await rejects(
    workflows.start(principal, a, { ...input, versionId: "5B" }),
    WorkflowAuthorityDenied,
  );
  await rejects(
    workflows.start(principal, a, {
      ...input,
      targets: { root: "9C", child: "9B" },
    }),
    WorkflowAuthorityDenied,
  );
  const run = await workflows.start(principal, a, input);
  deepStrictEqual(await workflows.start(principal, a, input), run);
  await rejects(
    workflows.start(principal, a, {
      ...input,
      targets: { root: "9B", child: "9B" },
    }),
    WorkflowStartConflict,
  );
  await queue.enqueue(enqueue, a, {
    runId: run.runId,
    occurrenceKey: "test-workflow",
    dueAt: new Date("2000-01-01"),
  });
  const claim = await queue.claim(worker, a);
  ok(claim);
  await pool.query("RESET ROLE");
  await pool.query(
    "UPDATE op.staff_role_assignments SET revoked_at=clock_timestamp()",
  );
  await pool.query(
    "UPDATE op.workflow_definition_versions SET superseded_at=clock_timestamp() WHERE id='5A'",
  );
  await pool.query("SET ROLE fixture_directory");

  await rejects(
    workflows.start({ ...principal, active: false }, a, input),
    WorkflowAuthorityDenied,
  );
  await rejects(
    workflows.start(principal, a, { ...input, key: "revoked-start-authority" }),
    WorkflowAuthorityDenied,
  );
  const root = {
    stepKey: "root",
    commandId: "record.edit@1",
    resourceId: "9A",
    fields: ["status"],
  } as const;
  const child = { ...root, stepKey: "child", resourceId: "9B" } as const;
  const never = async () => {
    throw new Error("unexpected handler");
  };
  await rejects(
    workflows.continueStep(workerB, a, claim, root, never),
    BusinessAccessDenied,
  );
  await rejects(
    workflows.continueStep(worker, a, claim, child, never),
    WorkflowAuthorityDenied,
  );
  await rejects(
    workflows.continueStep(
      worker,
      a,
      claim,
      { ...root, stepKey: "extra" },
      never,
    ),
    WorkflowAuthorityDenied,
  );
  await rejects(
    workflows.continueStep(
      worker,
      a,
      claim,
      { ...root, fields: ["hidden"] },
      never,
    ),
    WorkflowAuthorityDenied,
  );
  await rejects(
    workflows.continueStep(
      worker,
      a,
      claim,
      { ...root, resourceId: "9B" },
      never,
    ),
    WorkflowAuthorityDenied,
  );
  await rejects(
    workflows.continueStep(worker, a, { ...claim, attempt: "99" }, root, never),
    WorkflowAuthorityDenied,
  );
  const completed = await workflows.continueStep(
    worker,
    a,
    claim,
    root,
    async (tx, scope) => {
      equal(scope.startingUserId, "1A");
      equal(scope.workflowVersionId, "5A");
      deepStrictEqual(scope.actorBasis.actorCapacities, ["staff"]);
      await tx.query("INSERT INTO op.fixture_effects VALUES ($1,$2,$3)", [
        scope.effectId,
        tx.businessId,
        "9A",
      ]);
    },
  );
  deepStrictEqual(completed, { status: "completed" });
  deepStrictEqual(await workflows.continueStep(worker, a, claim, root, never), {
    status: "already-completed",
  });

  await rejects(
    workflows.continueStep(worker, a, claim, child, async (tx, scope) => {
      await tx.query("INSERT INTO op.fixture_effects VALUES ($1,$2,$3)", [
        scope.effectId,
        tx.businessId,
        "9B",
      ]);
      throw new Error("synthetic failure");
    }),
    /synthetic failure/,
  );
  await pool.query("RESET ROLE");
  equal(
    (await pool.query("SELECT count(*)::int AS count FROM op.fixture_effects"))
      .rows[0]?.count,
    1,
  );
  await pool.query("DELETE FROM op.fixture_records WHERE id='9B'");
  await pool.query("SET ROLE fixture_directory");
  await rejects(
    workflows.continueStep(worker, a, claim, child, never),
    WorkflowAuthorityDenied,
  );

  await pool.query("RESET ROLE");
  await pool.query(
    "INSERT INTO op.fixture_records (id,business_id,status) VALUES ('9B','2A','open')",
  );
  await pool.query("SET ROLE fixture_directory");
  const commands = new ProtectedCommands(pool, [
    {
      id: "record.edit@1",
      permission: "records.edit",
      resourceKind: "record",
      requiresRecord: true,
      allowedCallers: ["workflow"],
      loadRecord,
      parse(raw) {
        const input = objectInput(raw);
        if (Object.keys(input).length !== 1 || input.status !== "done")
          throw new CommandFailure(422, "VALIDATION_FAILED");
        return { status: "done" };
      },
      async execute(tx, scope) {
        equal(scope.actingUserId, "1A");
        await tx.query("INSERT INTO op.fixture_effects VALUES ($1,$2,$3)", [
          scope.effectId,
          tx.businessId,
          scope.resourceId,
        ]);
        return { committed: true };
      },
    },
  ]);
  const commandBody = {
    resourceId: "9B",
    expectedVersion: 1,
    input: { status: "done" },
  };
  await rejects(
    workflows.continueStep(
      worker,
      a,
      claim,
      { ...child, commandId: "record.other@1" },
      never,
    ),
    WorkflowAuthorityDenied,
  );
  await rejects(
    commands.dispatchWorkflow(
      workflows,
      worker,
      a,
      claim,
      "child",
      child.commandId,
      { ...commandBody, expectedVersion: 2 },
    ),
    { status: 412, code: "VERSION_CONFLICT" },
  );
  deepStrictEqual(
    await commands.dispatchWorkflow(
      workflows,
      worker,
      a,
      claim,
      "child",
      child.commandId,
      commandBody,
    ),
    { status: "completed" },
  );
  deepStrictEqual(
    await commands.dispatchWorkflow(
      workflows,
      worker,
      a,
      claim,
      "child",
      child.commandId,
      commandBody,
    ),
    { status: "already-completed" },
  );
  await pool.query("RESET ROLE");
  equal(
    (await pool.query("SELECT count(*)::int AS count FROM op.fixture_effects"))
      .rows[0]?.count,
    2,
  );
});
