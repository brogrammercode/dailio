import type { BusinessTransaction } from "./business-transaction.js";

// Use the same scoped locks for the entire transaction that begins or publishes work.
export async function lockPublicationScopes(
  tx: Pick<BusinessTransaction, "query">,
  businessId: string,
  scope: "module" | "workflow",
  ids: readonly string[],
) {
  for (const id of [...new Set(ids)].sort()) {
    await tx.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [
      "op:affected:" + scope + ":" + businessId + ":" + id,
    ]);
  }
}

export async function beginModuleWork(
  tx: BusinessTransaction,
  moduleId: string,
  revision: number,
  workId: string,
  kind: "attendance" | "subscription" | "approval" | "workflow-review",
): Promise<boolean> {
  await lockPublicationScopes(tx, tx.businessId, "module", [moduleId]);
  const inserted = await tx.query(
    `INSERT INTO op.module_ongoing_work (business_id,module_id,revision,work_id,kind)
     SELECT business_id,module_id,revision,$4,$5 FROM op.module_activations
     WHERE business_id=$1 AND module_id=$2 AND revision=$3 AND disabled_at IS NULL
     ON CONFLICT DO NOTHING`,
    [tx.businessId, moduleId, revision, workId, kind],
  );
  return inserted.rowCount === 1;
}

export async function finishModuleWork(
  tx: BusinessTransaction,
  moduleId: string,
  workId: string,
): Promise<void> {
  await lockPublicationScopes(tx, tx.businessId, "module", [moduleId]);
  await tx.query(
    `UPDATE op.module_ongoing_work SET finished_at=clock_timestamp()
     WHERE business_id=$1 AND module_id=$2 AND work_id=$3 AND finished_at IS NULL`,
    [tx.businessId, moduleId, workId],
  );
}
