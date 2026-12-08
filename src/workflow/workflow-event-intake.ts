import {
  BusinessAccess,
  type BusinessAuthority,
} from "../platform/business-access.js";
import { withBusinessTransaction } from "../platform/business-transaction.js";
import { isPlatformId } from "../platform/platform-id.js";
import type { PostgresPool } from "../platform/postgres-transaction.js";
import type { BuilderEvent } from "./definition-validator.js";
import { reconcileGraphWaits } from "./graph-progress.js";
import { lockWorkflowWaits } from "./wait-store.js";

export const workflowEventPermissions = {
  receive: "workflow.events.receive",
  reconcile: "workflow.waits.reconcile",
} as const;
const receiveRule = {
  permission: workflowEventPermissions.receive,
  allowedCallers: ["workflow", "provider-event"],
} as const;
const reconcileRule = {
  permission: workflowEventPermissions.reconcile,
  allowedCallers: ["workflow"],
} as const;

interface VerifiedWorkflowEvent {
  readonly id: string;
  readonly eventId: string;
  readonly correlation: "record" | "workflow";
  readonly correlationId: string;
  readonly occurredAt: Date;
}

export class WorkflowEventRejected extends Error {
  constructor() {
    super("Workflow event could not be accepted");
  }
}

export class WorkflowEventIntake {
  constructor(
    private readonly pool: PostgresPool,
    private readonly events: ReadonlyMap<string, BuilderEvent>,
  ) {}

  async receive(
    authority: BusinessAuthority,
    businessId: unknown,
    event: VerifiedWorkflowEvent,
  ) {
    const access = BusinessAccess.authorize(authority, businessId, receiveRule);
    const contract = this.events.get(event.eventId);
    if (
      !isPlatformId(event.id) ||
      !isPlatformId(event.correlationId) ||
      contract?.state !== "available" ||
      !contract.correlations.includes(event.correlation) ||
      !(event.occurredAt instanceof Date) ||
      !Number.isFinite(event.occurredAt.getTime())
    )
      throw new WorkflowEventRejected();
    return withBusinessTransaction(this.pool, access, async (tx) => {
      await lockWorkflowWaits(tx);
      const inserted = await tx.query(
        `INSERT INTO op.workflow_event_buffer (business_id,id,event_key,correlation_kind,correlation_id,occurred_at)
         SELECT $1,$2,$3,$4,$5,$6::timestamptz WHERE $6::timestamptz<=clock_timestamp()
         ON CONFLICT DO NOTHING`,
        [
          tx.businessId,
          event.id,
          event.eventId,
          event.correlation,
          event.correlationId,
          event.occurredAt,
        ],
      );
      if (!inserted.rowCount) {
        const same = await tx.query(
          `SELECT id FROM op.workflow_event_buffer WHERE business_id=$1 AND id=$2 AND event_key=$3
           AND correlation_kind=$4 AND correlation_id=$5 AND occurred_at=$6`,
          [
            tx.businessId,
            event.id,
            event.eventId,
            event.correlation,
            event.correlationId,
            event.occurredAt,
          ],
        );
        if (!same.rowCount) throw new WorkflowEventRejected();
        return { status: "duplicate" as const };
      }
      const runs = (
        await tx.query<{ run_id: string }>(
          `SELECT DISTINCT run_id FROM op.workflow_waits WHERE business_id=$1 AND event_key=$2
          AND correlation_kind=$3 AND correlation_id=$4 AND status='waiting' ORDER BY run_id LIMIT 32`,
          [
            tx.businessId,
            event.eventId,
            event.correlation,
            event.correlationId,
          ],
        )
      ).rows;
      for (const { run_id } of runs) await reconcileGraphWaits(tx, run_id);
      return { status: "accepted" as const };
    });
  }

  async reconcile(authority: BusinessAuthority, businessId: unknown) {
    const access = BusinessAccess.authorize(
      authority,
      businessId,
      reconcileRule,
    );
    return withBusinessTransaction(this.pool, access, async (tx) => {
      await lockWorkflowWaits(tx);
      // Include both expired waits and buffered matches beyond the per-delivery batch.
      const pending = (
        await tx.query<{ run_id: string }>(
          `SELECT DISTINCT waiting.run_id FROM op.workflow_waits AS waiting
         WHERE waiting.business_id=$1 AND waiting.status='waiting' AND (waiting.due_at<=clock_timestamp()
          OR EXISTS (SELECT 1 FROM op.workflow_event_buffer AS event
             WHERE event.business_id=waiting.business_id AND event.event_key=waiting.event_key
               AND event.correlation_kind=waiting.correlation_kind AND event.correlation_id=waiting.correlation_id
               AND event.occurred_at>=waiting.opened_at-interval '5 minutes' AND event.occurred_at<=waiting.due_at
               AND event.received_at<=waiting.due_at
               AND NOT EXISTS (SELECT 1 FROM op.workflow_waits AS used WHERE used.business_id=waiting.business_id
                 AND used.run_id=waiting.run_id AND used.matched_event_id=event.id)))
         ORDER BY waiting.run_id LIMIT 32`,
          [tx.businessId],
        )
      ).rows;
      for (const row of pending) await reconcileGraphWaits(tx, row.run_id);
      return pending.length;
    });
  }
}
