import type { ReadOnlyQueries } from "../business/business-authority-resolver.js";

export async function moduleDependencyIds(
  sql: ReadOnlyQueries,
  businessId: string,
  moduleId: string,
  revision: number,
) {
  return (
    await sql.query<{ module_id: string }>(
      `SELECT DISTINCT target.module_id
     FROM op.module_relationships AS relation
     JOIN op.custom_record_types AS target ON target.business_id=relation.business_id AND target.id=relation.target_type_id
     JOIN op.module_revisions AS snapshot ON snapshot.business_id=relation.business_id AND snapshot.module_id=relation.module_id
     WHERE snapshot.business_id=$1 AND snapshot.module_id=$2 AND snapshot.revision=$3 AND target.module_id<>snapshot.module_id
       AND (snapshot.fields -> relation.field_id ->> 'archived')::boolean=false
     ORDER BY target.module_id`,
      [businessId, moduleId, revision],
    )
  ).rows.map(({ module_id }) => module_id);
}

export async function moduleReadiness(
  sql: ReadOnlyQueries,
  businessId: string,
  moduleId: string,
  revision: number,
) {
  const dependencies = await moduleDependencyIds(
    sql,
    businessId,
    moduleId,
    revision,
  );
  const state = (
    await sql.query<{
      entitlement: boolean;
      dependency: boolean;
      provider: boolean;
    }>(
      `SELECT
       EXISTS (SELECT 1 FROM op.business_entitlements
         WHERE business_id=$1 AND capability='custom-records' AND starts_at<=clock_timestamp()
         AND (ends_at IS NULL OR ends_at>clock_timestamp()) AND revoked_at IS NULL) AS entitlement,
       NOT EXISTS (SELECT 1 FROM unnest($3::text[]) needed(module_id)
         WHERE NOT EXISTS (SELECT 1 FROM op.module_activations
           WHERE business_id=$1 AND module_id=needed.module_id AND disabled_at IS NULL)) AS dependency,
       NOT EXISTS (SELECT 1 FROM op.module_activation_providers AS required
         WHERE required.business_id=$1 AND required.module_id=$2 AND NOT EXISTS (
           SELECT 1 FROM op.business_provider_readiness AS provider
           WHERE provider.business_id=required.business_id AND provider.provider_key=required.provider_key
             AND provider.verified_at<=clock_timestamp() AND provider.revoked_at IS NULL)) AS provider`,
      [businessId, moduleId, dependencies],
    )
  ).rows[0]!;
  return state;
}
