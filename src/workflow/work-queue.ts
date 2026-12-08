import {
  BusinessAccess,
  type BusinessAuthority,
  type BusinessCommandAccess,
} from "../platform/business-access.js";
import {
  withBusinessTransaction,
  type BusinessTransaction,
} from "../platform/business-transaction.js";
import { allocatePlatformId } from "../platform/id-allocator.js";
import { isPlatformId } from "../platform/platform-id.js";
import type { PostgresPool } from "../platform/postgres-transaction.js";

export const queuePermissions = {
  enqueue: "workflow.jobs.enqueue",
  claim: "workflow.jobs.claim",
} as const;
const enqueueRule: BusinessCommandAccess = {
  permission: queuePermissions.enqueue,
  allowedCallers: ["operator", "workflow"],
};
const claimRule: BusinessCommandAccess = {
  permission: queuePermissions.claim,
  allowedCallers: ["workflow"],
};

export class QueueConflict extends Error {
  constructor() {
    super("Work occurrence conflicts with an existing job");
  }
}

interface JobClaim {
  readonly id: string;
  readonly attempt: string;
  readonly runId: string;
  readonly occurrenceKey: string;
}

interface QueueRow {
  id: string;
  due_at: Date;
}

const claimFence =
  "business_id = $1 AND id = $2 AND attempt = $3::bigint AND claimed_by = $4 AND status = 'claimed' AND lease_until > clock_timestamp()";

// The worker composition supplies a verified Business authority; this repository does not scan other tenants.
export class WorkQueue {
  constructor(
    private readonly pool: PostgresPool,
    private readonly leaseSeconds: number,
  ) {
    if (
      !Number.isSafeInteger(leaseSeconds) ||
      leaseSeconds <= 0 ||
      leaseSeconds > 3600
    ) {
      throw new TypeError("Invalid work lease duration");
    }
  }

  async enqueue(
    authority: BusinessAuthority,
    businessId: unknown,
    input: { runId: string; occurrenceKey: string; dueAt: Date },
  ): Promise<{ id: string }> {
    const access = BusinessAccess.authorize(authority, businessId, enqueueRule);
    const { runId, occurrenceKey, dueAt } = input;
    if (
      !isPlatformId(runId) ||
      typeof occurrenceKey !== "string" ||
      !/^[A-Za-z0-9_.:-]{1,128}$/.test(occurrenceKey) ||
      !(dueAt instanceof Date) ||
      !Number.isFinite(dueAt.getTime())
    )
      throw new QueueConflict();
    const due = dueAt.toISOString();
    return withBusinessTransaction(this.pool, access, async (tx) => {
      const existing = await this.findOccurrence(tx, runId, occurrenceKey);
      if (existing) return this.replay(existing, due);
      const run = await tx.query(
        "SELECT id FROM op.workflow_runs WHERE business_id = $1 AND id = $2",
        [tx.businessId, runId],
      );
      if (run.rowCount !== 1) throw new QueueConflict();
      const id = await allocatePlatformId(tx);
      const wrote = await tx.query(
        `INSERT INTO op.workflow_jobs (id,business_id,run_id,occurrence_key,due_at)
         VALUES ($1,$2,$3,$4,$5) ON CONFLICT (business_id,run_id,occurrence_key) DO NOTHING`,
        [id, tx.businessId, runId, occurrenceKey, due],
      );
      if (wrote.rowCount === 1) return { id };
      const winner = await this.findOccurrence(tx, runId, occurrenceKey);
      if (!winner) throw new QueueConflict();
      return this.replay(winner, due);
    });
  }

  async claim(
    authority: BusinessAuthority,
    businessId: unknown,
  ): Promise<JobClaim | undefined> {
    const access = BusinessAccess.authorize(authority, businessId, claimRule);
    return withBusinessTransaction(this.pool, access, async (tx) => {
      const row = (
        await tx.query<{
          id: string;
          attempt: string;
          run_id: string;
          occurrence_key: string;
        }>(
          `WITH candidate AS (
           SELECT id FROM op.workflow_jobs WHERE business_id = $1 AND due_at <= clock_timestamp()
             AND (status = 'queued' OR (status = 'claimed' AND lease_until <= clock_timestamp()))
           ORDER BY due_at,id LIMIT 1 FOR UPDATE SKIP LOCKED
         )
         UPDATE op.workflow_jobs AS job
         SET status = 'claimed', attempt = job.attempt + 1, claimed_by = $3,
             lease_until = clock_timestamp() + make_interval(secs => $2)
         FROM candidate WHERE job.business_id = $1 AND job.id = candidate.id
         RETURNING job.id, job.attempt::text AS attempt, job.run_id, job.occurrence_key`,
          [tx.businessId, this.leaseSeconds, tx.actorId],
        )
      ).rows[0];
      return row
        ? {
            id: row.id,
            attempt: row.attempt,
            runId: row.run_id,
            occurrenceKey: row.occurrence_key,
          }
        : undefined;
    });
  }

  async heartbeat(
    authority: BusinessAuthority,
    businessId: unknown,
    claim: JobClaim,
  ): Promise<boolean> {
    return this.fencedWrite(
      authority,
      businessId,
      claim,
      `UPDATE op.workflow_jobs SET lease_until = clock_timestamp() + make_interval(secs => $5) WHERE ${claimFence}`,
      [this.leaseSeconds],
    );
  }

  async checkpoint(
    authority: BusinessAuthority,
    businessId: unknown,
    claim: JobClaim,
    completedStepId: unknown,
  ): Promise<boolean> {
    if (!isPlatformId(completedStepId)) throw new QueueConflict();
    return this.fencedWrite(
      authority,
      businessId,
      claim,
      `UPDATE op.workflow_jobs AS job SET last_completed_step_id = $5 WHERE ${claimFence} AND EXISTS (SELECT 1 FROM op.workflow_run_steps AS step WHERE step.business_id = job.business_id AND step.run_id = job.run_id AND step.id = $5 AND step.completed_at IS NOT NULL)`,
      [completedStepId],
    );
  }

  async finish(
    authority: BusinessAuthority,
    businessId: unknown,
    claim: JobClaim,
    result: "completed" | "needs_review",
  ): Promise<boolean> {
    if (result !== "completed" && result !== "needs_review")
      throw new QueueConflict();
    return this.fencedWrite(
      authority,
      businessId,
      claim,
      `UPDATE op.workflow_jobs SET status = $5, lease_until = NULL, claimed_by = NULL WHERE ${claimFence}`,
      [result],
    );
  }

  async recordFailure(
    authority: BusinessAuthority,
    businessId: unknown,
    claim: JobClaim,
    category: "transient" | "uncertain-external" | "permanent",
  ) {
    if (
      category !== "transient" &&
      category !== "uncertain-external" &&
      category !== "permanent"
    )
      throw new QueueConflict();
    return this.fencedWrite(
      authority,
      businessId,
      claim,
      `UPDATE op.workflow_jobs SET
         status=CASE WHEN $5='transient' AND attempt-retry_floor<6 THEN 'queued' ELSE 'needs_review' END,
         review_code=CASE WHEN $5='transient' THEN
           CASE WHEN attempt-retry_floor>=6 THEN 'transient-exhausted' ELSE NULL END ELSE $5 END,
         due_at=CASE WHEN $5='transient' AND attempt-retry_floor<6 THEN
           clock_timestamp()+make_interval(secs=>power(2::double precision,least(attempt-retry_floor,6))+random())
           ELSE due_at END,
         lease_until=NULL,claimed_by=NULL WHERE ${claimFence}`,
      [category],
    );
  }

  private async fencedWrite(
    authority: BusinessAuthority,
    businessId: unknown,
    claim: JobClaim,
    statement: string,
    values: unknown[],
  ) {
    const access = BusinessAccess.authorize(authority, businessId, claimRule);
    if (
      !isPlatformId(claim.id) ||
      typeof claim.attempt !== "string" ||
      !/^[1-9][0-9]{0,18}$/.test(claim.attempt) ||
      BigInt(claim.attempt) > 9_223_372_036_854_775_807n
    )
      return false;
    return withBusinessTransaction(this.pool, access, async (tx) => {
      const result = await tx.query(statement, [
        tx.businessId,
        claim.id,
        claim.attempt,
        tx.actorId,
        ...values,
      ]);
      return result.rowCount === 1;
    });
  }

  private async findOccurrence(
    tx: BusinessTransaction,
    runId: string,
    occurrenceKey: string,
  ) {
    return (
      await tx.query<QueueRow>(
        "SELECT id, due_at FROM op.workflow_jobs WHERE business_id = $1 AND run_id = $2 AND occurrence_key = $3",
        [tx.businessId, runId, occurrenceKey],
      )
    ).rows[0];
  }

  private replay(job: QueueRow, due: string): { id: string } {
    if (job.due_at.toISOString() !== due) throw new QueueConflict();
    return { id: job.id };
  }
}
