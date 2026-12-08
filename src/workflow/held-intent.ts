import type { BusinessTransaction } from "../platform/business-transaction.js";
import {
  CommandFailure,
  type CommandInput,
} from "../platform/protected-commands.js";
import { openWorkflowTask } from "./tasks.js";

export interface HeldCommandBinding {
  readonly runId: string;
  readonly stepKey: string;
  readonly commandId: string;
  readonly resourceId: string;
  readonly expectedVersion: number;
  readonly input: CommandInput;
  readonly fields: readonly string[];
}
export type ResolveHeldApproval = (
  tx: BusinessTransaction,
  binding: HeldCommandBinding,
) => Promise<
  Omit<Parameters<typeof openWorkflowTask>[1], "runId" | "taskKey" | "mode"> & {
    mode: "any" | "all" | "threshold";
  }
>;

export async function saveHeldIntent(
  tx: BusinessTransaction,
  binding: HeldCommandBinding,
  intentId: string,
  digest: string,
  resolve: ResolveHeldApproval,
) {
  const step = (
    await tx.query<{ id: string }>(
      `SELECT step.id FROM op.workflow_run_steps AS step JOIN op.workflow_runs AS run
         ON run.business_id=step.business_id AND run.id=step.run_id
       LEFT JOIN op.workflow_graph_progress AS progress ON progress.business_id=run.business_id AND progress.run_id=run.id
       WHERE step.business_id=$1 AND step.run_id=$2 AND step.step_key=$3
         AND step.command_id=$4 AND step.resource_id=$5 AND step.field_names @> $6::text[]
         AND run.starting_user_id=$7 AND run.finished_at IS NULL AND step.completed_at IS NULL
         AND (progress.run_id IS NULL OR EXISTS (
           SELECT 1 FROM jsonb_array_elements(progress.definition->'nodes') AS node
           WHERE node->>'key'=$3 AND node->'input'=$8::jsonb
         )) FOR UPDATE OF step`,
      [
        tx.businessId,
        binding.runId,
        binding.stepKey,
        binding.commandId,
        binding.resourceId,
        binding.fields,
        tx.actorId,
        JSON.stringify(binding.input),
      ],
    )
  ).rows[0];
  if (!step) throw new CommandFailure(403, "FORBIDDEN");
  const policy = await resolve(tx, binding);
  if (
    policy.mode !== "any" &&
    policy.mode !== "all" &&
    policy.mode !== "threshold"
  )
    throw new CommandFailure(409, "APPROVAL_POLICY_UNAVAILABLE");
  const task = await openWorkflowTask(tx, {
    ...policy,
    runId: binding.runId,
    taskKey: "intent-" + intentId.toLowerCase(),
  });
  await tx.query(
    `INSERT INTO op.held_workflow_intents (id,business_id,run_id,step_id,approval_task_id,requested_by,
       command_id,resource_id,expected_version,input,input_digest)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11)`,
    [
      intentId,
      tx.businessId,
      binding.runId,
      step.id,
      task.id,
      tx.actorId,
      binding.commandId,
      binding.resourceId,
      binding.expectedVersion,
      JSON.stringify(binding.input),
      digest,
    ],
  );
  return { id: intentId, approvalTaskId: task.id, status: "pending-approval" };
}

export async function checkHeldIntent(
  tx: BusinessTransaction,
  id: string,
  scope: {
    runId: string;
    effectId: string;
    startingUserId: string;
    completed: boolean;
  },
  digest: string,
) {
  const row = (
    await tx.query<{ status: string; executed: boolean }>(
      `SELECT task.status,receipt.intent_id IS NOT NULL AS executed
       FROM op.held_workflow_intents AS intent
       JOIN op.workflow_tasks AS task ON task.business_id=intent.business_id AND task.run_id=intent.run_id AND task.id=intent.approval_task_id
       LEFT JOIN op.held_workflow_receipts AS receipt ON receipt.business_id=intent.business_id AND receipt.intent_id=intent.id
       WHERE intent.business_id=$1 AND intent.id=$2 AND intent.run_id=$3 AND intent.step_id=$4
         AND intent.requested_by=$5 AND intent.input_digest=$6`,
      [
        tx.businessId,
        id,
        scope.runId,
        scope.effectId,
        scope.startingUserId,
        digest,
      ],
    )
  ).rows[0];
  if (!row) throw new CommandFailure(403, "FORBIDDEN");
  if (row.status !== "approved")
    throw new CommandFailure(
      409,
      row.status === "rejected" ? "APPROVAL_REJECTED" : "APPROVAL_PENDING",
    );
  if (scope.completed !== row.executed)
    throw new CommandFailure(409, "INTENT_EXECUTION_CONFLICT");
}

export async function recordHeldExecution(
  tx: BusinessTransaction,
  id: string,
  stepId: string,
) {
  await tx.query(
    "INSERT INTO op.held_workflow_receipts (business_id,intent_id,step_id) VALUES ($1,$2,$3)",
    [tx.businessId, id, stepId],
  );
}
