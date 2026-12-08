import type { BusinessTransaction } from "../platform/business-transaction.js";
import { isPlatformId } from "../platform/platform-id.js";
import {
  CommandFailure,
  objectInput,
  type ProtectedCommand,
} from "../platform/protected-commands.js";
import { lockPublicationScopes } from "../platform/publication-locks.js";
import { graphSnapshot } from "./configuration-diff.js";
import { loadModule } from "./definition-registry.js";
import { rejectField } from "./field-values.js";

const base = {
  resourceKind: "module",
  requiresRecord: true,
  allowedCallers: ["operator"],
  loadRecord: loadModule,
} as const;

export async function publicationImpact(
  tx: BusinessTransaction,
  moduleId: string,
) {
  const published = await graphSnapshot(tx);
  const proposed = await graphSnapshot(tx, moduleId);
  const relations = (
    await tx.query<{
      from_module: string;
      to_module: string;
      field_id: string;
      target_published: boolean;
    }>(
      `SELECT relation.module_id AS from_module, target.module_id AS to_module,relation.field_id,
         EXISTS (SELECT 1 FROM op.module_publications WHERE business_id=relation.business_id AND module_id=target.module_id) AS target_published
       FROM op.module_relationships AS relation
       JOIN op.custom_record_types AS target ON target.business_id=relation.business_id AND target.id=relation.target_type_id
       WHERE relation.business_id=$1 LIMIT 1025`,
      [tx.businessId],
    )
  ).rows;
  if (relations.length > 1024)
    throw new CommandFailure(422, "DEFINITION_LIMIT");
  const modules = new Set([moduleId]);
  for (const affected of modules) {
    for (const graph of [published, proposed]) {
      for (const [fieldId, consumers] of graph.reverse) {
        if (graph.nodes.get(fieldId)?.module_id !== affected) continue;
        for (const consumer of consumers)
          modules.add(graph.nodes.get(consumer)!.module_id);
      }
      for (const relation of relations) {
        if (
          relation.to_module === affected &&
          graph.nodes.get(relation.field_id)?.definition.archived === false
        )
          modules.add(relation.from_module);
      }
    }
  }
  const fields = [
    ...new Set(
      [...published.nodes.values(), ...proposed.nodes.values()]
        .filter((field) => modules.has(field.module_id))
        .map((field) => field.id),
    ),
  ];
  const removed = new Set(
    fields.filter(
      (id) =>
        published.nodes.get(id)?.definition.archived === false &&
        proposed.nodes.get(id)?.definition.archived !== false,
    ),
  );
  const workflowRows = (
    await tx.query<{
      workflow_version_id: string;
      field_id: string;
      superseded_at: Date | null;
    }>(
      `SELECT dependency.workflow_version_id,dependency.field_id,version.superseded_at
       FROM op.workflow_field_dependencies AS dependency
       JOIN op.workflow_definition_versions AS version
         ON version.business_id=dependency.business_id AND version.id=dependency.workflow_version_id
       WHERE dependency.business_id=$1 AND dependency.field_id=ANY($2::text[]) AND version.published_at IS NOT NULL
       LIMIT 1025`,
      [tx.businessId, fields],
    )
  ).rows;
  if (workflowRows.length > 1024)
    throw new CommandFailure(422, "DEFINITION_LIMIT");
  return {
    modules: [...modules],
    workflows: workflowRows.map(
      ({ workflow_version_id }) => workflow_version_id,
    ),
    broken:
      relations.some(
        ({ from_module, to_module, field_id, target_published }) =>
          modules.has(from_module) &&
          proposed.nodes.get(field_id)?.definition.archived === false &&
          to_module !== moduleId &&
          !target_published,
      ) ||
      [...proposed.broken.keys()].some((id) =>
        modules.has(proposed.nodes.get(id)!.module_id),
      ) ||
      workflowRows.some(
        ({ field_id, superseded_at }) =>
          !superseded_at && removed.has(field_id),
      ),
  };
}

export const publishModule: ProtectedCommand = {
  ...base,
  allowedCallers: ["operator", "representative"],
  representativeScope: "configuration.publish",
  id: "configuration.module.publish@1",
  permission: "configuration.publish",
  parse(raw) {
    if (Object.keys(objectInput(raw)).length) return rejectField();
    return {};
  },
  async lockScope(tx, resourceId) {
    if (!resourceId) return rejectField();
    const impact = await publicationImpact(tx, resourceId);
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
    if (impact.broken)
      throw new CommandFailure(409, "CONFIGURATION_DEPENDENCY_CONFLICT");
    const blockers = await tx.query(
      `SELECT 1 FROM op.module_ongoing_work
       WHERE business_id=$1 AND module_id=ANY($2::text[]) AND finished_at IS NULL
       UNION ALL
       SELECT 1 FROM op.workflow_runs WHERE business_id=$1 AND workflow_version_id=ANY($3::text[]) AND finished_at IS NULL LIMIT 1`,
      [tx.businessId, impact.modules, impact.workflows],
    );
    if (blockers.rowCount) throw new CommandFailure(409, "PUBLICATION_BLOCKED");
    const coverage = await tx.query(
      `WITH latest_cases AS (
         SELECT DISTINCT ON (record_type_id,scenario_label) record_type_id,expected,outcome,passed
         FROM op.preview_scenarios
         WHERE business_id=$1 AND module_id=$2 AND revision=$3
         ORDER BY record_type_id,scenario_label,created_at DESC,id DESC
       )
       SELECT 1 FROM op.custom_record_types AS type
       WHERE type.business_id=$1 AND type.module_id=$2 AND (
         NOT EXISTS (SELECT 1 FROM latest_cases WHERE record_type_id=type.id AND expected='accepted' AND passed)
         OR EXISTS (SELECT 1 FROM latest_cases WHERE record_type_id=type.id AND NOT passed)
       ) LIMIT 1`,
      [tx.businessId, resourceId, expectedVersion],
    );
    if (coverage.rowCount) throw new CommandFailure(409, "PREVIEW_REQUIRED");
    const inserted = await tx.query(
      `INSERT INTO op.module_publications (business_id,module_id,revision,published_by,effect_id)
       VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING`,
      [tx.businessId, resourceId, expectedVersion, tx.actorId, effectId],
    );
    if (!inserted.rowCount) throw new CommandFailure(409, "ALREADY_PUBLISHED");
    await tx.query(
      `UPDATE op.module_activations SET revision=$3
       WHERE business_id=$1 AND module_id=$2 AND disabled_at IS NULL`,
      [tx.businessId, resourceId, expectedVersion],
    );
    return { id: resourceId, publishedVersion: expectedVersion };
  },
};

export const restoreModuleDraft: ProtectedCommand = {
  ...base,
  id: "configuration.module.restore-draft@1",
  permission: "configuration.restore",
  parse(raw) {
    const input = objectInput(raw);
    if (
      Object.keys(input).length !== 1 ||
      typeof input.publishedVersion !== "number" ||
      !Number.isInteger(input.publishedVersion) ||
      input.publishedVersion < 1 ||
      input.publishedVersion > 2147483647
    )
      return rejectField();
    return { publishedVersion: input.publishedVersion };
  },
  async execute(tx, { resourceId, expectedVersion, input, effectId }) {
    if (!isPlatformId(resourceId) || expectedVersion === undefined)
      return rejectField();
    const revision = expectedVersion + 1;
    const restored = await tx.query(
      `INSERT INTO op.module_revisions (business_id,module_id,revision,label,created_by,changed_by,effect_id,change_kind,fields,stages,restored_from)
       SELECT snapshot.business_id,snapshot.module_id,$4,snapshot.label,snapshot.created_by,$5,$6,
         'module_restored',snapshot.fields,snapshot.stages,snapshot.revision
       FROM op.module_publications AS publication
       JOIN op.module_revisions AS snapshot USING (business_id,module_id,revision)
       WHERE publication.business_id=$1 AND publication.module_id=$2 AND publication.revision=$3`,
      [
        tx.businessId,
        resourceId,
        input.publishedVersion,
        revision,
        tx.actorId,
        effectId,
      ],
    );
    if (!restored.rowCount) throw new CommandFailure(403, "FORBIDDEN");
    return {
      id: resourceId,
      draftVersion: revision,
      restoredFrom: input.publishedVersion,
    };
  },
};
