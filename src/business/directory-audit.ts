import type { BusinessTransaction } from "../platform/business-transaction.js";
import { allocatePlatformId } from "../platform/id-allocator.js";

export type DirectoryEvent =
  | "person_created"
  | "person_linked"
  | "company_created"
  | "team_created"
  | "team_member_added"
  | "capacity_activated"
  | "capacity_deactivated"
  | "contact_granted"
  | "contact_accepted"
  | "staff_invited"
  | "staff_invite_accepted"
  | "staff_invite_revoked"
  | "staff_access_requested"
  | "staff_access_approved"
  | "ownership_transfer_invited"
  | "ownership_transfer_revoked"
  | "ownership_transferred"
  | "ownership_relinquished"
  | "representative_granted"
  | "representative_expired"
  | "representative_renewed"
  | "customer_form_released"
  | "customer_form_submitted"
  | "media_attached"
  | "media_rejected"
  | "attendance_policy_published"
  | "attendance_evidence_captured"
  | "attendance_selfie_verified"
  | "attendance_clocked_in"
  | "attendance_clocked_out"
  | "attendance_punch_corrected"
  | "subscription_plan_version_created"
  | "subscription_drafted"
  | "representative_revoked";

export async function auditDirectory(
  tx: BusinessTransaction,
  event: DirectoryEvent,
  subjectId: string,
): Promise<void> {
  const auditId = await allocatePlatformId(tx);
  await tx.query(
    "INSERT INTO op.directory_audit (id, business_id, actor_id, event, subject_id, caller) VALUES ($1, $2, $3, $4, $5, $6)",
    [auditId, tx.businessId, tx.actorId, event, subjectId, tx.caller],
  );
  await tx.query(
    `INSERT INTO op.directory_event_outbox (id,business_id,audit_id,event,subject_id,actor_id,caller,schema_version)
     VALUES ($1,$2,$3,$4,$5,$6,$7,1)`,
    [
      await allocatePlatformId(tx),
      tx.businessId,
      auditId,
      event,
      subjectId,
      tx.actorId,
      tx.caller,
    ],
  );
}
