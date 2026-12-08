import { deepStrictEqual, equal, ok, rejects } from "node:assert/strict";
import { randomBytes } from "node:crypto";
import type { AddressInfo, Server } from "node:net";
import { test } from "node:test";
import { createApplication } from "../api/application.js";
import { actor } from "../business/directory-fixture.js";
import { withVerifiedBusinessContext } from "../platform/business-transaction.js";
import {
  objectInput,
  ProtectedCommands,
  type ProtectedCommand,
} from "../platform/protected-commands.js";
import { retryWorkflowJob } from "./run-recovery.js";
import { workflowTaskCommands } from "./tasks.js";
import {
  WorkflowAuthority,
  WorkflowAuthorityDenied,
} from "./workflow-authority.js";
import {
  loadFixtureWorkflowRecord,
  workflowFixture,
} from "./workflow-fixture.js";
import { WorkQueue, queuePermissions } from "./work-queue.js";

test("approval binds an exact intent and recovery preserves the committed effect", async (t) => {
  const pool = await workflowFixture(t, async (db) => {
    await db.exec(`
      INSERT INTO op.business_owners VALUES ('2A','1C',NULL);
      INSERT INTO op.staff_role_permissions VALUES ('2A','4A','workflow.runs.read','workflow-run','');
      ALTER TABLE op.workflow_jobs ADD COLUMN retry_floor bigint NOT NULL DEFAULT 0;
      ALTER TABLE op.workflow_jobs ADD COLUMN review_code text;
      ALTER TABLE op.workflow_tasks ADD COLUMN id text UNIQUE, ADD COLUMN task_key text, ADD COLUMN open_digest text,
        ADD COLUMN initiator_id text, ADD COLUMN exclude_initiator boolean, ADD COLUMN mode text,
        ADD COLUMN required_votes integer, ADD COLUMN deadline_at timestamptz, ADD COLUMN claimant_id text,
        ADD COLUMN version integer DEFAULT 1;
      ALTER TABLE op.workflow_tasks ALTER COLUMN status SET DEFAULT 'open';
      GRANT INSERT, UPDATE ON op.workflow_tasks TO fixture_directory;
      GRANT UPDATE ON op.fixture_records TO fixture_directory;
      CREATE TABLE op.workflow_task_history (id text PRIMARY KEY,business_id text,task_id text,actor_id text,action text,task_version int);
      CREATE TABLE op.workflow_task_eligible (business_id text,task_id text,user_id text,PRIMARY KEY(business_id,task_id,user_id));
      CREATE TABLE op.workflow_task_votes (business_id text,task_id text,voter_id text,decision text,PRIMARY KEY(business_id,task_id,voter_id));
      CREATE TABLE op.held_workflow_intents (id text PRIMARY KEY,business_id text,run_id text,step_id text,approval_task_id text,
        requested_by text,command_id text,resource_id text,expected_version int,input jsonb,input_digest text,requested_at timestamptz DEFAULT clock_timestamp());
      CREATE TABLE op.held_workflow_receipts (business_id text,intent_id text,step_id text,PRIMARY KEY(business_id,intent_id),UNIQUE(business_id,step_id));
      CREATE TABLE op.workflow_recovery_audit (id text PRIMARY KEY,business_id text,run_id text,job_id text,actor_id text,prior_attempt bigint,reason text);
      CREATE TABLE op.workflow_waits (business_id text,run_id text,node_key text,status text,due_at timestamptz,opened_at timestamptz);
    `);
    for (const table of [
      "workflow_task_history",
      "workflow_task_eligible",
      "workflow_task_votes",
      "held_workflow_intents",
      "held_workflow_receipts",
      "workflow_recovery_audit",
      "workflow_waits",
    ])
      await db.exec(`GRANT SELECT,INSERT ON op.${table} TO fixture_directory;
      ALTER TABLE op.${table} ENABLE ROW LEVEL SECURITY; ALTER TABLE op.${table} FORCE ROW LEVEL SECURITY;
      CREATE POLICY fixture_scope ON op.${table} TO fixture_directory
        USING (business_id=current_setting('dailio.business_id',true))
        WITH CHECK (business_id=current_setting('dailio.business_id',true));`);
  });
  const rule = {
    permission: "records.edit",
    resourceKind: "record",
    requiresRecord: true,
    allowedCallers: ["operator", "workflow"] as const,
    loadRecord: loadFixtureWorkflowRecord,
  };
  const edit: ProtectedCommand = {
    ...rule,
    id: "record.edit@1",
    approval: "required",
    parse(raw) {
      const value = objectInput(raw);
      if (typeof value.status !== "string" || Object.keys(value).length !== 1)
        throw new Error("Invalid fixture");
      return { status: value.status };
    },
    async execute(tx, { effectId, resourceId, expectedVersion, input }) {
      await tx.query("INSERT INTO op.fixture_effects VALUES ($1,$2,$3)", [
        effectId,
        tx.businessId,
        resourceId,
      ]);
      await tx.query(
        "UPDATE op.fixture_records SET status=$3,version=version+1 WHERE business_id=$1 AND id=$2 AND version=$4",
        [tx.businessId, resourceId, input.status, expectedVersion],
      );
      return {};
    },
  };
  const owner = randomBytes(32).toString("base64url"),
    staff = randomBytes(32).toString("base64url");
  const sessions = {
    async authenticate(value: unknown) {
      if (value === staff) return { userId: "1A", sessionId: "7A" };
      if (value === owner) return { userId: "1C", sessionId: "7B" };
      return undefined;
    },
  };
  const commands = new ProtectedCommands(pool, [
    edit,
    retryWorkflowJob,
    ...workflowTaskCommands,
  ]);
  const api = await createApplication(
    undefined,
    { commands, sessions },
    undefined,
    {
      pool,
      sessions,
      commands,
      resolveApproval: async () => ({
        mode: "all",
        excludeInitiator: true,
        eligible: ["1C"],
        deadline: new Date(Date.now() + 600_000),
      }),
    },
  );
  t.after(() => api.close());
  await api.listen(0, "127.0.0.1");
  const { port } = (api.getHttpServer() as Server).address() as AddressInfo;
  const request = (path: string, token: string, body?: object, key?: string) =>
    fetch(`http://127.0.0.1:${port}/v1/businesses/${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
        ...(key ? { "Idempotency-Key": key } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  const flow = new WorkflowAuthority(pool, pool, new Map([[edit.id, rule]]));
  const starter = { userId: "1A", caller: "operator", active: true } as const;
  const run = await flow.start(starter, "2A", {
    versionId: "5A",
    key: "fixture-held-start-01",
    targets: { root: "9A", child: "9B" },
  });
  const payload = {
    resourceId: "9A",
    expectedVersion: 1,
    input: { status: "closed" },
  };
  const route = `2A/workflow-runs/${run.runId}`;
  const hold = { ...payload, commandId: edit.id, stepKey: "root" };
  equal(
    (
      await request(
        "2A/commands/record.edit@1",
        staff,
        payload,
        "blocked-direct-command",
      )
    ).status,
    409,
  );
  equal(
    (await request(route + "/intents", owner, hold, "unauthorized-hold-owner"))
      .status,
    403,
  );
  equal(
    (
      await request(
        route + "/intents",
        staff,
        { ...hold, resourceId: "9C" },
        "foreign-hold-command",
      )
    ).status,
    403,
  );
  const heldResponse = await request(
    route + "/intents",
    staff,
    hold,
    "fixture-held-request-01",
  );
  equal(heldResponse.status, 200);
  const held = (await heldResponse.json()) as {
    id: string;
    approvalTaskId: string;
  };
  deepStrictEqual(
    await (
      await request(route + "/intents", staff, hold, "fixture-held-request-01")
    ).json(),
    held,
  );
  equal(
    (
      await request(
        route + "/intents",
        staff,
        { ...hold, input: { status: "different" } },
        "fixture-held-request-01",
      )
    ).status,
    409,
  );

  const queue = new WorkQueue(pool, 300);
  const worker = actor("1B", "2A", [queuePermissions.claim], "workflow");
  const enqueue = actor("1A", "2A", [queuePermissions.enqueue]);
  await queue.enqueue(enqueue, "2A", {
    runId: run.runId,
    occurrenceKey: "root",
    dueAt: new Date(Date.now() - 1_000),
  });
  const claim = await queue.claim(worker, "2A");
  ok(claim);
  await rejects(
    commands.dispatchWorkflow(
      flow,
      worker,
      "2A",
      claim,
      "root",
      edit.id,
      payload,
    ),
    { code: "APPROVAL_REQUIRED" },
  );
  await rejects(
    commands.dispatchWorkflow(
      flow,
      worker,
      "2A",
      claim,
      "root",
      edit.id,
      payload,
      held.id,
    ),
    { code: "APPROVAL_PENDING" },
  );
  const vote = (id: string, decision: string, token = owner) =>
    request(
      "2A/commands/workflow.task.vote@1",
      token,
      { resourceId: id, expectedVersion: 1, input: { decision } },
      "approval-intent-" + decision + "-" + id,
    );
  equal((await vote(held.approvalTaskId, "approve", staff)).status, 403);
  equal((await vote(held.approvalTaskId, "approve")).status, 200);
  await rejects(
    commands.dispatchWorkflow(
      flow,
      worker,
      "2A",
      claim,
      "root",
      edit.id,
      { ...payload, input: { status: "different" } },
      held.id,
    ),
    { code: "FORBIDDEN" },
  );
  const ctx = { businessId: "2A", actorId: "1C", caller: "operator" as const };
  await withVerifiedBusinessContext(pool, ctx, (tx) =>
    tx.query(
      "UPDATE op.fixture_records SET version=2 WHERE business_id='2A' AND id='9A'",
    ),
  );
  await rejects(
    commands.dispatchWorkflow(
      flow,
      worker,
      "2A",
      claim,
      "root",
      edit.id,
      payload,
      held.id,
    ),
    { code: "VERSION_CONFLICT" },
  );
  const next = { ...payload, expectedVersion: 2 };
  const heldNext = (await (
    await request(
      route + "/intents",
      staff,
      { ...hold, ...next },
      "fixture-held-request-02",
    )
  ).json()) as typeof held;
  equal((await vote(heldNext.approvalTaskId, "approve")).status, 200);
  await withVerifiedBusinessContext(pool, ctx, (tx) =>
    tx.query(
      "UPDATE op.workflow_jobs SET lease_until=clock_timestamp()-interval '1 second' WHERE id=$1",
      [claim.id],
    ),
  );
  const reclaimed = await queue.claim(worker, "2A");
  ok(reclaimed);
  await rejects(
    commands.dispatchWorkflow(
      flow,
      worker,
      "2A",
      claim,
      "root",
      edit.id,
      next,
      heldNext.id,
    ),
    WorkflowAuthorityDenied,
  );
  equal(
    (
      await commands.dispatchWorkflow(
        flow,
        worker,
        "2A",
        reclaimed,
        "root",
        edit.id,
        next,
        heldNext.id,
      )
    ).status,
    "completed",
  );
  equal(
    (
      await commands.dispatchWorkflow(
        flow,
        worker,
        "2A",
        reclaimed,
        "root",
        edit.id,
        next,
        heldNext.id,
      )
    ).status,
    "already-completed",
  );
  await queue.finish(worker, "2A", reclaimed, "completed");
  await withVerifiedBusinessContext(pool, ctx, async (tx) => {
    equal(
      (
        await tx.query(
          "SELECT id FROM op.fixture_effects WHERE business_id='2A'",
        )
      ).rowCount,
      1,
    );
    equal(
      (
        await tx.query(
          "SELECT intent_id FROM op.held_workflow_receipts WHERE business_id='2A'",
        )
      ).rows[0]?.intent_id,
      heldNext.id,
    );
  });

  const blocked = (await (
    await request(
      route + "/intents",
      staff,
      {
        resourceId: "9B",
        expectedVersion: 1,
        input: { status: "review" },
        stepKey: "child",
        commandId: edit.id,
      },
      "fixture-held-request-child",
    )
  ).json()) as typeof held;
  equal((await vote(blocked.approvalTaskId, "reject")).status, 200);
  const childJob = await queue.enqueue(enqueue, "2A", {
    runId: run.runId,
    occurrenceKey: "child",
    dueAt: new Date(Date.now() - 1_000),
  });
  let nextClaim = await queue.claim(worker, "2A");
  ok(nextClaim);
  await rejects(
    commands.dispatchWorkflow(
      flow,
      worker,
      "2A",
      nextClaim,
      "child",
      edit.id,
      { resourceId: "9B", expectedVersion: 1, input: { status: "review" } },
      blocked.id,
    ),
    { code: "APPROVAL_REJECTED" },
  );
  for (let attempt = 1; attempt <= 6; attempt++) {
    equal(
      await queue.recordFailure(worker, "2A", nextClaim, "transient"),
      true,
    );
    if (attempt < 6) {
      await withVerifiedBusinessContext(pool, ctx, (tx) =>
        tx.query(
          "UPDATE op.workflow_jobs SET due_at=clock_timestamp() WHERE id=$1",
          [childJob.id],
        ),
      );
      nextClaim = await queue.claim(worker, "2A");
      ok(nextClaim);
    }
  }
  const retry = {
    resourceId: childJob.id,
    expectedVersion: 6,
    input: { reason: "temporary-error-resolved" },
  };
  equal(
    (
      await request(
        "2A/commands/workflow.job.retry@1",
        staff,
        retry,
        "retry-no-permission-1",
      )
    ).status,
    403,
  );
  const requeue = await request(
    "2A/commands/workflow.job.retry@1",
    owner,
    retry,
    "recover-exhausted-001",
  );
  equal(requeue.status, 200);
  const result = await requeue.json();
  deepStrictEqual(
    await (
      await request(
        "2A/commands/workflow.job.retry@1",
        owner,
        retry,
        "recover-exhausted-001",
      )
    ).json(),
    result,
  );
  const resumed = await queue.claim(worker, "2A");
  ok(resumed);
  equal(resumed.id, childJob.id);
  equal(resumed.attempt, "7");
  equal(
    await queue.recordFailure(worker, "2A", resumed, "uncertain-external"),
    true,
  );
  equal(
    (
      await request(
        "2A/commands/workflow.job.retry@1",
        owner,
        { ...retry, expectedVersion: 7 },
        "retry-uncertain-block",
      )
    ).status,
    409,
  );

  const timeline = await request(route, staff);
  equal(timeline.status, 200);
  const progress = (await timeline.json()) as {
    intents: { status: string }[];
    jobs: { reviewCode: string | null }[];
  };
  ok(progress.intents.some((intent) => intent.status === "executed"));
  ok(progress.jobs.some((job) => job.reviewCode === "uncertain-external"));
  equal(JSON.stringify(progress).includes("closed"), false);
  equal((await request(`2B/workflow-runs/${run.runId}`, staff)).status, 403);
});
