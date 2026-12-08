import {
  deepStrictEqual,
  equal,
  notEqual,
  ok,
  rejects,
} from "node:assert/strict";
import { test } from "node:test";
import { BusinessAccessDenied } from "../platform/business-access.js";
import {
  actor,
  businessA as a,
  businessB as b,
  directoryFixture,
} from "../business/directory-fixture.js";
import {
  QueueConflict,
  WorkQueue,
  queuePermissions as p,
} from "./work-queue.js";

test("scheduled occurrences deduplicate and stale or foreign worker claims cannot advance jobs", async (t) => {
  const pool = await directoryFixture(t, async (db) => {
    await db.exec(`
      CREATE TABLE op.workflow_runs (id text NOT NULL, business_id text NOT NULL, PRIMARY KEY(business_id,id));
      INSERT INTO op.workflow_runs VALUES ('3A','2A'),('3B','2B'),('3C','2A');
      CREATE TABLE op.workflow_run_steps (id text, business_id text, run_id text, completed_at timestamptz,
        UNIQUE(business_id,run_id,id));
      INSERT INTO op.workflow_run_steps VALUES
        ('4A','2A','3A',clock_timestamp()),('4B','2B','3B',clock_timestamp()),('4C','2A','3C',clock_timestamp());
      CREATE TABLE op.workflow_jobs (
        id text PRIMARY KEY, business_id text NOT NULL, run_id text NOT NULL, occurrence_key text NOT NULL,
        due_at timestamptz NOT NULL, status text NOT NULL DEFAULT 'queued', attempt bigint NOT NULL DEFAULT 0,
        lease_until timestamptz, claimed_by text, last_completed_step_id text,
        UNIQUE(business_id,run_id,occurrence_key),
        FOREIGN KEY (business_id,run_id) REFERENCES op.workflow_runs(business_id,id),
        FOREIGN KEY (business_id,run_id,last_completed_step_id) REFERENCES op.workflow_run_steps(business_id,run_id,id)
      );
      GRANT SELECT ON op.workflow_runs, op.workflow_run_steps, op.workflow_jobs TO fixture_directory;
      GRANT INSERT, UPDATE ON op.workflow_jobs TO fixture_directory;
    `);
    for (const table of [
      "workflow_runs",
      "workflow_run_steps",
      "workflow_jobs",
    ]) {
      await db.exec(`
        ALTER TABLE op.${table} ENABLE ROW LEVEL SECURITY;
        ALTER TABLE op.${table} FORCE ROW LEVEL SECURITY;
        CREATE POLICY fixture_scope ON op.${table} TO fixture_directory
         USING (business_id = nullif(current_setting('dailio.business_id', true), ''))
         WITH CHECK (business_id = nullif(current_setting('dailio.business_id', true), ''));
      `);
    }
  });
  const queue = new WorkQueue(pool, 300);
  const operator = actor("1A", a, [p.enqueue]);
  const worker = actor("1B", a, [p.claim], "workflow");
  const nextWorker = actor("1C", a, [p.claim], "workflow");
  const workerB = actor("1B", b, [p.claim, p.enqueue], "workflow");
  const past = new Date("2000-01-01T00:00:00Z");
  const input = { runId: "3A", occurrenceKey: "2026-12-08:due", dueAt: past };
  const jobs = await Promise.all([
    queue.enqueue(operator, a, input),
    queue.enqueue(operator, a, input),
  ]);
  deepStrictEqual(jobs[0], jobs[1]);
  await rejects(
    queue.enqueue(operator, a, {
      ...input,
      dueAt: new Date("2001-01-01T00:00:00Z"),
    }),
    QueueConflict,
  );
  await rejects(
    queue.enqueue(operator, a, {
      ...input,
      runId: "3B",
      occurrenceKey: "foreign-run",
    }),
    QueueConflict,
  );
  await rejects(queue.claim(operator, a), BusinessAccessDenied);
  await queue.enqueue(workerB, b, { ...input, runId: "3B" });
  await queue.enqueue(operator, a, {
    ...input,
    occurrenceKey: "future",
    dueAt: new Date("2099-01-01T00:00:00Z"),
  });
  const old = await queue.claim(worker, a);
  ok(old);
  equal(old.id, jobs[0]?.id);
  equal(await queue.claim(nextWorker, a), undefined);
  equal(await queue.heartbeat(nextWorker, a, old), false);
  equal(await queue.heartbeat(worker, a, old), true);
  equal(await queue.checkpoint(worker, a, old, "4B"), false);
  equal(await queue.checkpoint(worker, a, old, "4C"), false);
  equal(await queue.checkpoint(worker, a, old, "4A"), true);
  equal(await queue.finish(workerB, b, old, "completed"), false);

  await pool.query("RESET ROLE");
  await pool.query(
    "UPDATE op.workflow_jobs SET lease_until = timestamp '2000-01-01' WHERE id = $1",
    [old.id],
  );
  await pool.query("SET ROLE fixture_directory");
  equal(await queue.heartbeat(worker, a, old), false);
  const reclaimed = await queue.claim(nextWorker, a);
  ok(reclaimed);
  equal(reclaimed.id, old.id);
  notEqual(reclaimed.attempt, old.attempt);
  equal(await queue.finish(worker, a, old, "completed"), false);
  equal(await queue.finish(nextWorker, a, reclaimed, "needs_review"), true);
  equal(await queue.claim(worker, a), undefined);
  equal((await queue.claim(workerB, b))?.runId, "3B");
});
