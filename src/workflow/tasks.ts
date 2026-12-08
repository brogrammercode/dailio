import { directoryDigest } from "../business/directory-command.js";
import type { ReadOnlyQueries } from "../business/business-authority-resolver.js";
import type { BusinessTransaction } from "../platform/business-transaction.js";
import { allocatePlatformId } from "../platform/id-allocator.js";
import { isPlatformId } from "../platform/platform-id.js";
import {
  CommandFailure,
  objectInput,
  type CommandInput,
  type ProtectedCommand,
} from "../platform/protected-commands.js";

type TaskMode = "work" | "any" | "all" | "threshold";
type Decision = "approve" | "reject";
interface Task {
  readonly id: string;
  readonly version: number;
  readonly mode: TaskMode;
  readonly status: string;
  readonly claimant_id: string | null;
  readonly initiator_id: string;
  readonly exclude_initiator: boolean;
  readonly required_votes: number | null;
  readonly on_time: boolean;
}

function invalid(): never {
  throw new CommandFailure(422, "VALIDATION_FAILED");
}
function forbidden(): never {
  throw new CommandFailure(403, "FORBIDDEN");
}
function conflict(code = "TASK_STATE_CONFLICT"): never {
  throw new CommandFailure(409, code);
}

async function task(sql: ReadOnlyQueries, businessId: string, id: string) {
  return (
    await sql.query<Task>(
      `SELECT id,version,mode,status,claimant_id,initiator_id,exclude_initiator,required_votes,
        deadline_at>clock_timestamp() AS on_time FROM op.workflow_tasks WHERE business_id=$1 AND id=$2`,
      [businessId, id],
    )
  ).rows[0];
}

async function taskFacts(sql: ReadOnlyQueries, businessId: string, id: string) {
  const row = await task(sql, businessId, id);
  return (
    row && {
      businessId,
      resourceId: id,
      version: row.version,
      status: row.status,
      ownerUserId: row.initiator_id,
      assignedUserIds: row.claimant_id ? [row.claimant_id] : [],
    }
  );
}

async function ensureEligible(
  tx: BusinessTransaction,
  row: Task,
  actorId: string,
) {
  if (row.exclude_initiator && row.initiator_id === actorId) forbidden();
  const result = await tx.query(
    `SELECT 1 FROM op.workflow_task_eligible AS eligible WHERE eligible.business_id=$1 AND eligible.task_id=$2 AND eligible.user_id=$3
      AND (EXISTS (SELECT 1 FROM op.business_owners WHERE business_id=$1 AND user_id=$3 AND revoked_at IS NULL)
       OR EXISTS (SELECT 1 FROM op.business_people AS person JOIN op.person_capacities AS capacity
         ON capacity.business_id=person.business_id AND capacity.entity_id=person.id
         WHERE person.business_id=$1 AND person.user_id=$3 AND person.blocked_at IS NULL AND person.archived_at IS NULL
           AND capacity.capacity='staff' AND capacity.active))
      AND NOT EXISTS (SELECT 1 FROM op.business_people WHERE business_id=$1 AND user_id=$3 AND blocked_at IS NOT NULL)`,
    [tx.businessId, row.id, actorId],
  );
  if (!result.rowCount) forbidden();
}

function readEmpty(raw: unknown) {
  if (Object.keys(objectInput(raw)).length) invalid();
  return {};
}
function readId(raw: unknown, key: string) {
  const values = objectInput(raw);
  const id = values[key];
  if (Object.keys(values).length !== 1 || !isPlatformId(id)) return invalid();
  return { [key]: id };
}
function readDecision(raw: unknown) {
  const { decision, ...extra } = objectInput(raw);
  if (
    Object.keys(extra).length ||
    (decision !== "approve" && decision !== "reject")
  )
    return invalid();
  return { decision };
}

function transition(
  name: string,
  permission: string,
  parse: ProtectedCommand["parse"],
  change: (
    tx: BusinessTransaction,
    row: Task,
    input: CommandInput,
    effectId: string,
  ) => Promise<{ status: string; claimant: string | null; result?: object }>,
): ProtectedCommand {
  return {
    id: "workflow.task." + name + "@1",
    permission,
    resourceKind: "workflow-task",
    requiresRecord: true,
    allowedCallers: ["operator"],
    loadRecord: taskFacts,
    authorizationFields: () => [],
    parse,
    async execute(tx, { resourceId, expectedVersion, input, effectId }) {
      if (!resourceId || expectedVersion === undefined) return invalid();
      const row = await task(tx, tx.businessId, resourceId);
      if (!row || row.version !== expectedVersion)
        throw new CommandFailure(412, "VERSION_CONFLICT");
      if (!row.on_time) return conflict("TASK_DEADLINE_PASSED");
      const outcome = await change(tx, row, input, effectId);
      const saved = await tx.query(
        `UPDATE op.workflow_tasks SET status=$3,claimant_id=$4,version=version+1
         WHERE business_id=$1 AND id=$2 AND version=$5 AND deadline_at>clock_timestamp()`,
        [tx.businessId, row.id, outcome.status, outcome.claimant, row.version],
      );
      if (!saved.rowCount) return conflict();
      await tx.query(
        `INSERT INTO op.workflow_task_history (id,business_id,task_id,actor_id,action,task_version)
         VALUES ($1,$2,$3,$4,$5,$6)`,
        [effectId, tx.businessId, row.id, tx.actorId, name, row.version + 1],
      );
      return {
        id: row.id,
        version: row.version + 1,
        status: outcome.status,
        ...outcome.result,
      };
    },
  };
}

export const workflowTaskCommands: readonly ProtectedCommand[] = [
  transition("claim", "workflow.tasks.claim", readEmpty, async (tx, row) => {
    await ensureEligible(tx, row, tx.actorId);
    if (row.mode !== "work" || row.status !== "open") return conflict();
    return { status: "claimed", claimant: tx.actorId };
  }),
  transition(
    "complete",
    "workflow.tasks.complete",
    readEmpty,
    async (tx, row) => {
      await ensureEligible(tx, row, tx.actorId);
      if (
        row.mode !== "work" ||
        row.status !== "claimed" ||
        row.claimant_id !== tx.actorId
      )
        return conflict();
      return { status: "completed", claimant: tx.actorId };
    },
  ),
  transition(
    "delegate",
    "workflow.tasks.delegate",
    (raw) => readId(raw, "recipientId"),
    async (tx, row, input, effectId) => {
      await ensureEligible(tx, row, tx.actorId);
      if (
        row.mode !== "work" ||
        row.status !== "claimed" ||
        row.claimant_id !== tx.actorId
      )
        return conflict();
      const recipient = String(input.recipientId);
      if (recipient === tx.actorId) return invalid();
      await ensureEligible(tx, row, recipient);
      const offered = await tx.query(
        `INSERT INTO op.workflow_task_delegations (id,business_id,task_id,proposed_by,recipient_id,offered_version)
       VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING`,
        [
          effectId,
          tx.businessId,
          row.id,
          tx.actorId,
          recipient,
          row.version + 1,
        ],
      );
      if (!offered.rowCount) return conflict();
      return {
        status: row.status,
        claimant: row.claimant_id,
        result: { delegationId: effectId },
      };
    },
  ),
  transition(
    "accept-delegation",
    "workflow.tasks.accept-delegation",
    (raw) => readId(raw, "delegationId"),
    async (tx, row, input) => {
      await ensureEligible(tx, row, tx.actorId);
      if (row.mode !== "work" || row.status !== "claimed" || !row.claimant_id)
        return conflict();
      const accepted = await tx.query(
        `UPDATE op.workflow_task_delegations SET accepted_at=clock_timestamp()
       WHERE business_id=$1 AND task_id=$2 AND id=$3 AND recipient_id=$4 AND proposed_by=$5
         AND offered_version=$6 AND accepted_at IS NULL`,
        [
          tx.businessId,
          row.id,
          input.delegationId,
          tx.actorId,
          row.claimant_id,
          row.version,
        ],
      );
      if (!accepted.rowCount) return forbidden();
      return { status: row.status, claimant: tx.actorId };
    },
  ),
  transition(
    "vote",
    "workflow.approvals.vote",
    readDecision,
    async (tx, row, input) => {
      await ensureEligible(tx, row, tx.actorId);
      if (row.mode === "work" || row.status !== "open") return conflict();
      const vote = await tx.query(
        `INSERT INTO op.workflow_task_votes (business_id,task_id,voter_id,decision)
       VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING`,
        [tx.businessId, row.id, tx.actorId, input.decision as Decision],
      );
      if (!vote.rowCount) return conflict("APPROVAL_ALREADY_CAST");
      const counts = (
        await tx.query<{
          approved: number;
          rejected: number;
          eligible: number;
        }>(
          `SELECT count(*) FILTER (WHERE vote.decision='approve')::int AS approved,
        count(*) FILTER (WHERE vote.decision='reject')::int AS rejected,count(*)::int AS eligible
       FROM op.workflow_task_eligible AS eligible
       LEFT JOIN op.workflow_task_votes AS vote ON vote.business_id=eligible.business_id
         AND vote.task_id=eligible.task_id AND vote.voter_id=eligible.user_id
       WHERE eligible.business_id=$1 AND eligible.task_id=$2
         AND (NOT $3::boolean OR eligible.user_id<>$4)`,
          [tx.businessId, row.id, row.exclude_initiator, row.initiator_id],
        )
      ).rows[0]!;
      const needed =
        row.mode === "all"
          ? counts.eligible
          : row.mode === "any"
            ? 1
            : row.required_votes!;
      const status =
        counts.approved >= needed
          ? "approved"
          : counts.eligible - counts.rejected < needed
            ? "rejected"
            : "open";
      return { status, claimant: null };
    },
  ),
];

// Called by the authorized workflow runtime with a server-resolved roster; this is not an operator DTO.
export async function openWorkflowTask(
  tx: BusinessTransaction,
  policy: {
    runId: string;
    taskKey: string;
    mode: TaskMode;
    deadline: Date;
    eligible: readonly string[];
    excludeInitiator: boolean;
    requiredVotes?: number;
  },
) {
  const { runId, taskKey, mode, deadline, excludeInitiator, requiredVotes } =
    policy;
  if (
    !isPlatformId(runId) ||
    !/^[a-z][a-z0-9_-]{0,63}$/u.test(taskKey) ||
    !(deadline instanceof Date) ||
    !Number.isFinite(deadline.getTime()) ||
    policy.eligible.length > 64 ||
    !policy.eligible.every(isPlatformId) ||
    (mode === "threshold" &&
      (typeof requiredVotes !== "number" ||
        !Number.isInteger(requiredVotes) ||
        requiredVotes < 1)) ||
    (mode !== "threshold" && requiredVotes !== undefined)
  )
    return invalid();
  await tx.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [
    JSON.stringify(["workflow-task", tx.businessId, runId, taskKey]),
  ]);
  const roster = [...new Set(policy.eligible)].sort();
  const fingerprint = directoryDigest(
    JSON.stringify([
      mode,
      deadline.toISOString(),
      excludeInitiator,
      requiredVotes ?? null,
      roster,
    ]),
  );
  const previous = (
    await tx.query<{ id: string; open_digest: string }>(
      "SELECT id,open_digest FROM op.workflow_tasks WHERE business_id=$1 AND run_id=$2 AND task_key=$3",
      [tx.businessId, runId, taskKey],
    )
  ).rows[0];
  if (previous) {
    if (previous.open_digest !== fingerprint) return conflict();
    return { id: previous.id };
  }
  const run = (
    await tx.query<{ starting_user_id: string }>(
      `SELECT starting_user_id FROM op.workflow_runs WHERE business_id=$1 AND id=$2 AND finished_at IS NULL
       AND $3::timestamptz>clock_timestamp() FOR UPDATE`,
      [tx.businessId, runId, deadline],
    )
  ).rows[0];
  if (!run) return forbidden();
  const eligible = roster.filter(
    (id) => !excludeInitiator || id !== run.starting_user_id,
  );
  if (
    !eligible.length ||
    (requiredVotes !== undefined && requiredVotes > eligible.length)
  )
    return invalid();
  const id = await allocatePlatformId(tx);
  await tx.query(
    `INSERT INTO op.workflow_tasks (id,business_id,run_id,task_key,open_digest,initiator_id,exclude_initiator,mode,required_votes,deadline_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
    [
      id,
      tx.businessId,
      runId,
      taskKey,
      fingerprint,
      run.starting_user_id,
      excludeInitiator,
      mode,
      requiredVotes ?? null,
      deadline,
    ],
  );
  const opened = await task(tx, tx.businessId, id);
  if (!opened) return forbidden();
  for (const user of eligible) {
    await tx.query(
      "INSERT INTO op.workflow_task_eligible (business_id,task_id,user_id) VALUES ($1,$2,$3)",
      [tx.businessId, id, user],
    );
    await ensureEligible(tx, opened, user);
  }
  return { id };
}
