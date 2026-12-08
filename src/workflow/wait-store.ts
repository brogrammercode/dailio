import type { BusinessTransaction } from "../platform/business-transaction.js";
import type { CompiledWorkflow } from "./definition-validator.js";

type WaitNode = Extract<CompiledWorkflow["nodes"][number], { kind: "wait" }>;

export async function lockWorkflowWaits(tx: BusinessTransaction) {
  await tx.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [
    "op:workflow-waits:" + tx.businessId,
  ]);
}

export async function openGraphWait(
  tx: BusinessTransaction,
  runId: string,
  node: WaitNode,
  correlationId: string,
) {
  await tx.query(
    `INSERT INTO op.workflow_waits (business_id,run_id,node_key,event_key,correlation_kind,correlation_id,opened_at,due_at)
     SELECT $1,$2,$3,$4,$5,$6,stamp.now,stamp.now+make_interval(secs=>$7)
     FROM (SELECT clock_timestamp() AS now) AS stamp ON CONFLICT DO NOTHING`,
    [
      tx.businessId,
      runId,
      node.key,
      node.eventId,
      node.correlation,
      correlationId,
      node.timeoutSeconds,
    ],
  );
}

export async function settleGraphWait(
  tx: BusinessTransaction,
  runId: string,
  key: string,
) {
  // Record the match and consume it for this run before advancing the graph in the same transaction.
  const outcome = (
    await tx.query<{ status: "matched" | "timed-out" }>(
      `WITH eligible AS (
       SELECT event.id FROM op.workflow_event_buffer AS event
       JOIN op.workflow_waits AS waiting ON waiting.business_id=event.business_id AND waiting.event_key=event.event_key
         AND waiting.correlation_kind=event.correlation_kind AND waiting.correlation_id=event.correlation_id
       WHERE waiting.business_id=$1 AND waiting.run_id=$2 AND waiting.node_key=$3 AND waiting.status='waiting'
         AND event.occurred_at>=waiting.opened_at-interval '5 minutes' AND event.occurred_at<=waiting.due_at
         AND event.received_at<=waiting.due_at
         AND NOT EXISTS (SELECT 1 FROM op.workflow_waits AS consumed
           WHERE consumed.business_id=$1 AND consumed.run_id=$2 AND consumed.matched_event_id=event.id)
       ORDER BY event.received_at,event.id LIMIT 1
     )
     UPDATE op.workflow_waits SET status=CASE WHEN EXISTS(SELECT 1 FROM eligible) THEN 'matched' ELSE 'timed-out' END,
       matched_event_id=(SELECT id FROM eligible),completed_at=clock_timestamp()
     WHERE business_id=$1 AND run_id=$2 AND node_key=$3 AND status='waiting'
       AND (due_at<=clock_timestamp() OR EXISTS(SELECT 1 FROM eligible)) RETURNING status`,
      [tx.businessId, runId, key],
    )
  ).rows[0];
  return outcome?.status;
}
