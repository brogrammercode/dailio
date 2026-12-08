import type { ReadOnlyQueries } from "../business/business-authority-resolver.js";
import {
  CommandFailure,
  objectInput,
  type ProtectedCommand,
} from "../platform/protected-commands.js";
import { lockPublicationScopes } from "../platform/publication-locks.js";
import { rejectField } from "./field-values.js";
import { moduleDependencyIds, moduleReadiness } from "./module-readiness.js";
import { publicationImpact } from "./publication.js";

async function loadPublishedModule(
  sql: ReadOnlyQueries,
  businessId: string,
  moduleId: string,
) {
  const row = (
    await sql.query<{ revision: number; created_by: string }>(
      `SELECT publication.revision,snapshot.created_by FROM op.module_publications AS publication
     JOIN op.module_revisions AS snapshot USING (business_id,module_id,revision)
     JOIN op.businesses AS business ON business.id=publication.business_id AND business.status='active'
     WHERE publication.business_id=$1 AND publication.module_id=$2 ORDER BY publication.revision DESC LIMIT 1`,
      [businessId, moduleId],
    )
  ).rows[0];
  return (
    row && {
      businessId,
      resourceId: moduleId,
      version: row.revision,
      ownerUserId: row.created_by,
    }
  );
}

const base = {
  resourceKind: "module",
  requiresRecord: true,
  allowedCallers: ["operator"],
  loadRecord: loadPublishedModule,
  parse(raw: unknown) {
    if (Object.keys(objectInput(raw)).length) return rejectField();
    return {};
  },
} as const;

export const activateModule: ProtectedCommand = {
  ...base,
  id: "configuration.module.activate@1",
  permission: "configuration.activate",
  async lockScope(tx, moduleId) {
    if (!moduleId) return rejectField();
    const published = await loadPublishedModule(tx, tx.businessId, moduleId);
    if (!published) throw new CommandFailure(403, "FORBIDDEN");
    const prerequisites = await moduleDependencyIds(
      tx,
      tx.businessId,
      moduleId,
      published.version,
    );
    await lockPublicationScopes(tx, tx.businessId, "module", [
      moduleId,
      ...prerequisites,
    ]);
  },
  async execute(tx, { resourceId, expectedVersion, effectId }) {
    if (!resourceId || expectedVersion === undefined) return rejectField();
    const checks = await moduleReadiness(
      tx,
      tx.businessId,
      resourceId,
      expectedVersion,
    );
    const state = Object.values(checks).every(Boolean) ? "active" : "pending";
    if (state === "active")
      await tx.query(
        `INSERT INTO op.module_activations (business_id,module_id,revision)
       VALUES ($1,$2,$3)
       ON CONFLICT (business_id,module_id) DO UPDATE SET revision=EXCLUDED.revision,disabled_at=NULL`,
        [tx.businessId, resourceId, expectedVersion],
      );
    await tx.query(
      `INSERT INTO op.module_activation_attempts (id,business_id,module_id,revision,actor_id,state,checks)
       VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb)`,
      [
        effectId,
        tx.businessId,
        resourceId,
        expectedVersion,
        tx.actorId,
        state,
        JSON.stringify(checks),
      ],
    );
    return { id: resourceId, version: expectedVersion, state, checks };
  },
};

export const disableModule: ProtectedCommand = {
  ...base,
  id: "configuration.module.disable@1",
  permission: "configuration.disable",
  async lockScope(tx, moduleId) {
    if (!moduleId) return rejectField();
    const impact = await publicationImpact(tx, moduleId);
    await lockPublicationScopes(tx, tx.businessId, "module", impact.modules);
    await lockPublicationScopes(
      tx,
      tx.businessId,
      "workflow",
      impact.workflows,
    );
  },
  async execute(tx, { resourceId, expectedVersion, effectId }) {
    if (!resourceId || expectedVersion === undefined) return rejectField();
    const impact = await publicationImpact(tx, resourceId);
    const blocked = await tx.query(
      `SELECT 1 FROM op.module_activations WHERE business_id=$1 AND module_id=ANY($2::text[]) AND module_id<>$4 AND disabled_at IS NULL
       UNION ALL SELECT 1 FROM op.module_ongoing_work WHERE business_id=$1 AND module_id=$4 AND finished_at IS NULL
       UNION ALL SELECT 1 FROM op.workflow_runs WHERE business_id=$1 AND workflow_version_id=ANY($3::text[]) AND finished_at IS NULL LIMIT 1`,
      [tx.businessId, impact.modules, impact.workflows, resourceId],
    );
    if (blocked.rowCount)
      throw new CommandFailure(409, "MODULE_DISABLE_BLOCKED");
    const updated = await tx.query(
      "UPDATE op.module_activations SET disabled_at=clock_timestamp() WHERE business_id=$1 AND module_id=$2 AND disabled_at IS NULL",
      [tx.businessId, resourceId],
    );
    if (!updated.rowCount) throw new CommandFailure(409, "MODULE_NOT_ACTIVE");
    await tx.query(
      `INSERT INTO op.module_activation_attempts (id,business_id,module_id,revision,actor_id,state,checks)
       VALUES ($1,$2,$3,$4,$5,'disabled','{}'::jsonb)`,
      [effectId, tx.businessId, resourceId, expectedVersion, tx.actorId],
    );
    return { id: resourceId, version: expectedVersion, state: "disabled" };
  },
};
