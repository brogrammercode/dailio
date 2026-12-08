import type { BusinessTransaction } from "../platform/business-transaction.js";
import { CommandFailure } from "../platform/protected-commands.js";
import {
  resolveAttendancePolicy,
  type AttendancePolicySnapshot,
} from "./attendance-policy.js";
import type { PunchDirection } from "./evidence.js";

interface OpenSession {
  id: string;
  snapshot: AttendancePolicySnapshot;
  opened_at: Date;
  opened_local_day: string;
}

export async function openAttendanceSession(
  tx: BusinessTransaction,
  personId: string,
) {
  return (
    await tx.query<OpenSession>(
      `SELECT id,snapshot,opened_at,opened_local_day::text
     FROM op.attendance_sessions WHERE business_id=$1 AND person_id=$2 AND closed_at IS NULL`,
      [tx.businessId, personId],
    )
  ).rows[0];
}

export async function resolvePunchPolicy(
  tx: BusinessTransaction,
  personId: string,
  direction: PunchDirection,
) {
  if (direction === "out") {
    const existing = await openAttendanceSession(tx, personId);
    if (!existing) throw new CommandFailure(409, "ATTENDANCE_SESSION_NOT_OPEN");
    return existing.snapshot;
  }
  return resolveAttendancePolicy(tx, personId);
}
