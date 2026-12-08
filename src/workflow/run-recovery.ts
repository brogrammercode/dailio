import {
  evaluateScopedBusinessOperation,
  type ReadOnlyQueries,
} from "../business/business-authority-resolver.js";
import type { BusinessTransaction } from "../platform/business-transaction.js";
import {
  CommandFailure,
  objectInput,
  type ProtectedCommand,
} from "../platform/protected-commands.js";

const runRead = {
  permission: "workflow.runs.read",
  resourceKind: "workflow-run",
  requiresRecord: true,
  allowedCallers: ["operator"],
} as const;
const reasons = ["dependency-restored", "temporary-error-resolved"] as const;

async function runFacts(sql: ReadOnlyQueries, businessId: string, id: string) {
  const row = (
    await sql.query<{ starting_user_id: string; finished_at: Date | null }>(
      "SELECT starting_user_id,finished_at FROM op.workflow_runs WHERE business_id=$1 AND id=$2",
      [businessId, id],
    )
  ).rows[0];
  return (
    row && {
      businessId,
      resourceId: id,
      ownerUserId: row.starting_user_id,
      status: row.finished_at ? "finished" : "ongoing",
    }
  );
}

export const retryWorkflowJob: ProtectedCommand = {
  id: "workflow.job.retry@1",
  permission: "workflow.runs.retry",
  resourceKind: "workflow-job",
  requiresRecord: true,
  allowedCallers: ["operator"],
  authorizationFields: () => [],
  parse(raw) {
    const input = objectInput(raw);
    if (
      Object.keys(input).length !== 1 ||
      !reasons.some((reason) => reason === input.reason)
    )
      throw new CommandFailure(422, "VALIDATION_FAILED");
    return { reason: String(input.reason) };
  },
  async loadRecord(sql, businessId, id) {
    const row = (
      await sql.query<{
        attempt: string;
        starting_user_id: string;
        status: string;
      }>(
        `SELECT job.attempt::text,job.status,run.starting_user_id FROM op.workflow_jobs AS job
       JOIN op.workflow_runs AS run ON run.business_id=job.business_id AND run.id=job.run_id
       WHERE job.business_id=$1 AND job.id=$2`,
        [businessId, id],
      )
    ).rows[0];
    const version = Number(row?.attempt);
    return row && Number.isSafeInteger(version) && version > 0
      ? {
          businessId,
          resourceId: id,
          version,
          ownerUserId: row.starting_user_id,
          status: row.status,
        }
      : undefined;
  },
  async execute(tx, { resourceId, expectedVersion, input, effectId }) {
    const changed = await tx.query<{ run_id: string }>(
      `UPDATE op.workflow_jobs AS job SET status='queued',due_at=clock_timestamp(),retry_floor=job.attempt,review_code=NULL
       WHERE job.business_id=$1 AND job.id=$2 AND job.attempt=$3 AND job.status='needs_review'
         AND job.review_code='transient-exhausted'
         AND EXISTS (SELECT 1 FROM op.workflow_runs AS run
           WHERE run.business_id=job.business_id AND run.id=job.run_id AND run.finished_at IS NULL)
         AND (job.occurrence_key NOT LIKE 'graph-step:%' OR NOT EXISTS (
           SELECT 1 FROM op.workflow_run_steps AS step WHERE step.business_id=job.business_id AND step.run_id=job.run_id
             AND step.step_key=substring(job.occurrence_key from 12) AND step.completed_at IS NOT NULL))
       RETURNING run_id`,
      [tx.businessId, resourceId, expectedVersion],
    );
    const updated = changed.rows[0];
    if (!updated) throw new CommandFailure(409, "WORK_NOT_RETRYABLE");
    await tx.query(
      `INSERT INTO op.workflow_recovery_audit (id,business_id,run_id,job_id,actor_id,prior_attempt,reason)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [
        effectId,
        tx.businessId,
        updated.run_id,
        resourceId,
        tx.actorId,
        expectedVersion,
        input.reason,
      ],
    );
    return {
      id: resourceId,
      runId: updated.run_id,
      version: expectedVersion,
      status: "queued",
    };
  },
};

export async function readRunTimeline(tx: BusinessTransaction, runId: string) {
  const actor = { userId: tx.actorId, caller: tx.caller, active: true };
  const result = await evaluateScopedBusinessOperation(
    tx,
    actor,
    tx.businessId,
    runRead,
    { resourceId: runId },
    runFacts,
  );
  if (!result.allowed) throw new CommandFailure(403, "FORBIDDEN");
  const head = await runFacts(tx, tx.businessId, runId);
  const args = [tx.businessId, runId];
  const steps = (
    await tx.query(
      `SELECT step.step_key AS "stepKey",step.completed_at AS "completedAt" FROM op.workflow_run_steps AS step
     WHERE business_id=$1 AND run_id=$2 ORDER BY step_key LIMIT 64`,
      args,
    )
  ).rows;
  const jobs = (
    await tx.query(
      `SELECT id,status,attempt::text AS attempt,review_code AS "reviewCode" FROM op.workflow_jobs
     WHERE business_id=$1 AND run_id=$2 ORDER BY due_at,id LIMIT 100`,
      args,
    )
  ).rows;
  const waits = (
    await tx.query(
      `SELECT node_key AS "nodeKey",status,due_at AS "dueAt" FROM op.workflow_waits
     WHERE business_id=$1 AND run_id=$2 ORDER BY opened_at,node_key LIMIT 64`,
      args,
    )
  ).rows;
  const intents = (
    await tx.query(
      `SELECT intent.id,CASE WHEN receipt.intent_id IS NULL THEN task.status ELSE 'executed' END AS status
     FROM op.held_workflow_intents AS intent JOIN op.workflow_tasks AS task
       ON task.business_id=intent.business_id AND task.run_id=intent.run_id AND task.id=intent.approval_task_id
     LEFT JOIN op.held_workflow_receipts AS receipt ON receipt.business_id=intent.business_id AND receipt.intent_id=intent.id
     WHERE intent.business_id=$1 AND intent.run_id=$2 ORDER BY intent.requested_at,intent.id LIMIT 100`,
      args,
    )
  ).rows;
  return { id: runId, status: head?.status, steps, jobs, waits, intents };
}
