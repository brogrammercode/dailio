import { deepStrictEqual, equal, ok, rejects } from "node:assert/strict";
import { test } from "node:test";
import { actor } from "../business/directory-fixture.js";
import { BusinessAccessDenied } from "../platform/business-access.js";
import { withVerifiedBusinessContext } from "../platform/business-transaction.js";
import {
  compileWorkflow,
  type WorkflowCatalogue,
} from "./definition-validator.js";
import { WorkflowAuthority } from "./workflow-authority.js";
import {
  loadFixtureWorkflowRecord,
  workflowFixture,
} from "./workflow-fixture.js";
import {
  WorkflowEventIntake,
  WorkflowEventRejected,
  workflowEventPermissions,
} from "./workflow-event-intake.js";
import { WorkQueue, queuePermissions } from "./work-queue.js";

test("early events match once, preserve Business scope and permit a durable timeout after the next wait", async (t) => {
  const trigger = "checks.opened@1";
  const eventId = "checks.verified@1";
  const events: WorkflowCatalogue["events"] = new Map([
    [trigger, { state: "available", correlations: ["record"] }],
    [eventId, { state: "available", correlations: ["record"] }],
  ]);
  const compiled = compileWorkflow(
    {
      trigger,
      entry: "first",
      nodes: [
        {
          kind: "wait",
          key: "first",
          eventId,
          correlation: "record",
          binding: "source",
          timeoutSeconds: 300,
          onMatch: "write",
          onTimeout: "review",
        },
        {
          kind: "command",
          key: "write",
          commandId: "record.edit@1",
          binding: "source",
          input: {},
          fields: ["7A"],
          onSuccess: "again",
        },
        {
          kind: "wait",
          key: "again",
          eventId,
          correlation: "record",
          binding: "source",
          timeoutSeconds: 300,
          onMatch: "done",
          onTimeout: "review",
        },
        { kind: "end", key: "done" },
        { kind: "handoff", key: "review", queue: "operations-review" },
      ],
    },
    {
      events,
      commands: new Map([
        [
          "record.edit@1",
          {
            allowedCallers: ["workflow"],
            designPermission: "workflow.compose.record",
            canFail: false,
            parse: () => ({}),
          },
        ],
      ]),
    },
  );
  const pool = await workflowFixture(t, async (db) => {
    await db.query(
      "INSERT INTO op.workflow_graph_drafts(id,business_id,definition) VALUES ('35B','2A',$1::jsonb)",
      [JSON.stringify(compiled)],
    );
    await db.exec(`
CREATE TABLE op.workflow_event_buffer (
  business_id text NOT NULL,
  id text NOT NULL,
  event_key text NOT NULL,
  correlation_kind text NOT NULL CHECK (correlation_kind IN ('record','workflow')),
  correlation_id text NOT NULL,
  occurred_at timestamptz NOT NULL,
  received_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (occurred_at<=received_at),
  PRIMARY KEY (business_id,id)
);
CREATE TABLE op.workflow_waits (
  business_id text NOT NULL,
  run_id text NOT NULL,
  node_key text NOT NULL,
  event_key text NOT NULL,
  correlation_kind text NOT NULL CHECK (correlation_kind IN ('record','workflow')),
  correlation_id text NOT NULL,
  opened_at timestamptz NOT NULL,
  due_at timestamptz NOT NULL CHECK (due_at>opened_at),
  status text NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting','matched','timed-out')),
  matched_event_id text,
  completed_at timestamptz,
  PRIMARY KEY (business_id,run_id,node_key),
  UNIQUE (business_id,run_id,matched_event_id),
  FOREIGN KEY (business_id,matched_event_id) REFERENCES op.workflow_event_buffer(business_id,id),
  CHECK ((status='matched')=(matched_event_id IS NOT NULL) AND (status='waiting')=(completed_at IS NULL))
);
CREATE INDEX op_event_match ON op.workflow_event_buffer(business_id,event_key,correlation_kind,correlation_id,occurred_at,received_at,id);
CREATE INDEX op_pending_wait_match ON op.workflow_waits(business_id,event_key,correlation_kind,correlation_id,run_id) WHERE status='waiting';
CREATE INDEX op_pending_wait_due ON op.workflow_waits(business_id,due_at,run_id) WHERE status='waiting';

      GRANT SELECT,INSERT ON op.workflow_event_buffer,op.workflow_waits TO fixture_directory;
      GRANT UPDATE ON op.workflow_waits TO fixture_directory;
      INSERT INTO op.workflow_definition_versions VALUES ('5C','2A',clock_timestamp(),NULL,'35B');
      INSERT INTO op.staff_role_permissions VALUES ('2A','4A','records.edit','record','7A');
      INSERT INTO op.workflow_definition_steps VALUES ('2A','5C','write',NULL,'record.edit@1',ARRAY['7A']);
    `);
    for (const table of ["workflow_event_buffer", "workflow_waits"]) {
      await db.exec(`ALTER TABLE op.${table} ENABLE ROW LEVEL SECURITY;
        ALTER TABLE op.${table} FORCE ROW LEVEL SECURITY;
        CREATE POLICY fixture_scope ON op.${table} TO fixture_directory
          USING (business_id=current_setting('dailio.business_id',true))
          WITH CHECK (business_id=current_setting('dailio.business_id',true));`);
    }
  });
  const workflow = new WorkflowAuthority(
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
          loadRecord: loadFixtureWorkflowRecord,
        },
      ],
    ]),
  );
  const intake = new WorkflowEventIntake(pool, events);
  const worker = actor(
    "1B",
    "2A",
    [
      queuePermissions.claim,
      workflowEventPermissions.receive,
      workflowEventPermissions.reconcile,
    ],
    "workflow",
  );
  const foreign = actor(
    "1B",
    "2B",
    [workflowEventPermissions.receive],
    "workflow",
  );
  const stale = {
    id: "61A",
    eventId,
    correlation: "record" as const,
    correlationId: "9A",
    occurredAt: new Date(Date.now() - 20 * 60 * 1000),
  };
  const early = {
    ...stale,
    id: "61B",
    occurredAt: new Date(Date.now() - 1000),
  };
  await rejects(intake.receive(foreign, "2A", early), BusinessAccessDenied);
  await rejects(
    intake.receive(worker, "2A", { ...early, eventId: "checks.verified@2" }),
    WorkflowEventRejected,
  );
  equal((await intake.receive(foreign, "2B", early)).status, "accepted");
  equal((await intake.receive(worker, "2A", stale)).status, "accepted");
  const operator = { active: true, userId: "1A", caller: "operator" } as const;
  const run = await workflow.start(operator, "2A", {
    versionId: "5C",
    key: "early-events-start-key",
    targets: { write: "9A" },
  });
  const queue = new WorkQueue(pool, 300);
  equal(await queue.claim(worker, "2A"), undefined);
  equal((await intake.receive(worker, "2A", early)).status, "accepted");
  equal((await intake.receive(worker, "2A", early)).status, "duplicate");
  await rejects(
    intake.receive(worker, "2A", { ...early, correlationId: "9B" }),
    WorkflowEventRejected,
  );
  const job = await queue.claim(worker, "2A");
  ok(job);
  equal(job.occurrenceKey, "graph-step:write");
  await workflow.continueStep(
    worker,
    "2A",
    job,
    {
      stepKey: "write",
      resourceId: "9A",
      commandId: "record.edit@1",
      fields: ["7A"],
      input: {},
    },
    async () => {},
  );
  await queue.finish(worker, "2A", job, "completed");
  equal((await intake.receive(worker, "2A", early)).status, "duplicate");
  equal(await intake.reconcile(worker, "2A"), 0);

  const context = {
    businessId: "2A",
    actorId: "1B",
    caller: "workflow" as const,
  };
  const read = () =>
    withVerifiedBusinessContext(
      pool,
      context,
      async (tx) =>
        (
          await tx.query(
            "SELECT node_key,status,matched_event_id FROM op.workflow_waits WHERE run_id=$1 ORDER BY node_key",
            [run.runId],
          )
        ).rows,
    );
  deepStrictEqual(await read(), [
    { node_key: "again", status: "waiting", matched_event_id: null },
    { node_key: "first", status: "matched", matched_event_id: "61B" },
  ]);
  await withVerifiedBusinessContext(pool, context, async (tx) => {
    await tx.query(
      `UPDATE op.workflow_waits SET opened_at=clock_timestamp()-interval '301 seconds',
      due_at=clock_timestamp()-interval '1 second' WHERE run_id=$1 AND status='waiting'`,
      [run.runId],
    );
  });
  equal(await intake.reconcile(worker, "2A"), 1);
  equal(await intake.reconcile(worker, "2A"), 0);
  deepStrictEqual(await read(), [
    { node_key: "again", status: "timed-out", matched_event_id: null },
    { node_key: "first", status: "matched", matched_event_id: "61B" },
  ]);
  await withVerifiedBusinessContext(pool, context, async (tx) => {
    const state = (
      await tx.query<{ handoffs: Record<string, unknown> }>(
        "SELECT state->'handoffs' AS handoffs FROM op.workflow_graph_progress WHERE run_id=$1",
        [run.runId],
      )
    ).rows[0];
    ok(state && Object.hasOwn(state.handoffs, "review"));
    equal(
      (
        await tx.query(
          "SELECT id FROM op.workflow_runs WHERE id=$1 AND finished_at IS NULL",
          [run.runId],
        )
      ).rowCount,
      1,
    );
  });
});
