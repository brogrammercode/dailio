import { evaluateScopedBusinessOperation } from "../business/business-authority-resolver.js";
import type { BusinessTransaction } from "../platform/business-transaction.js";
import { CommandFailure } from "../platform/protected-commands.js";
import type { Expression } from "./calculations.js";
import { loadModule } from "./definition-registry.js";
import { principal } from "./record-relationships.js";

interface ConfigField {
  readonly id: string;
  readonly module_id: string;
  readonly kind: string;
  readonly definition: {
    label: string;
    archived: boolean;
    expression?: Expression;
  };
}

interface Revision {
  readonly revision: number;
  readonly label: string;
}

const readConfiguration = {
  permission: "configuration.modules.read",
  resourceKind: "module",
  requiresRecord: true,
  allowedCallers: ["operator"],
} as const;

function upstream(expression: Expression): readonly string[] {
  switch (expression.kind) {
    case "literal":
      return [];
    case "field":
      return [expression.id];
    case "aggregate":
      return expression.fieldId
        ? [expression.relationshipId, expression.fieldId]
        : [expression.relationshipId];
    case "binary":
      return [...upstream(expression.left), ...upstream(expression.right)];
    case "if":
      return [
        ...upstream(expression.condition),
        ...upstream(expression.yes),
        ...upstream(expression.no),
      ];
  }
}

export function configurationGraph(fields: readonly ConfigField[]) {
  const nodes = new Map(fields.map((field) => [field.id, field]));
  const reverse = new Map<string, Set<string>>();
  const broken = new Map<string, Set<string>>();
  for (const source of fields) {
    if (source.definition.archived || !source.definition.expression) continue;
    for (const id of new Set(upstream(source.definition.expression))) {
      const consumers = reverse.get(id) ?? new Set<string>();
      consumers.add(source.id);
      reverse.set(id, consumers);
      const dependency = nodes.get(id);
      if (!dependency || dependency.definition.archived) {
        const invalid = broken.get(source.id) ?? new Set<string>();
        invalid.add(id);
        broken.set(source.id, invalid);
      }
    }
  }
  return { nodes, reverse, broken };
}

type Graph = ReturnType<typeof configurationGraph>;

export async function graphSnapshot(
  tx: BusinessTransaction,
  candidateModuleId?: string,
) {
  const result = await tx.query<ConfigField>(
    `WITH revisions AS (
       SELECT module_id,max(revision) AS revision FROM op.module_publications
       WHERE business_id=$1 AND ($2::text IS NULL OR module_id <> $2) GROUP BY module_id
       UNION ALL
       (SELECT module_id,revision FROM op.module_revisions
        WHERE business_id=$1 AND module_id=$2 ORDER BY revision DESC LIMIT 1)
     )
     SELECT field.id,field.module_id,field.kind,snapshot.fields -> field.id AS definition
     FROM revisions
     JOIN op.module_revisions AS snapshot ON snapshot.business_id=$1 AND snapshot.module_id=revisions.module_id AND snapshot.revision=revisions.revision
     JOIN op.module_fields AS field ON field.business_id=snapshot.business_id AND field.module_id=snapshot.module_id
     WHERE snapshot.fields ? field.id LIMIT 1025`,
    [tx.businessId, candidateModuleId ?? null],
  );
  if (result.rows.length > 1024)
    throw new CommandFailure(422, "DEFINITION_LIMIT");
  return configurationGraph(result.rows);
}

// Traversal never uses hidden configuration as a bridge in a caller-facing result.
async function visibleConsumers(
  graph: Graph,
  root: string,
  visible: (field: ConfigField) => Promise<boolean>,
) {
  const seen = new Set([root]);
  const pending = [root];
  const output: { fieldId: string; moduleId: string; label: string }[] = [];
  for (let current = 0; current < pending.length; current++) {
    for (const id of graph.reverse.get(pending[current]!) ?? []) {
      if (seen.has(id)) continue;
      seen.add(id);
      const field = graph.nodes.get(id)!;
      if (!(await visible(field))) continue;
      output.push({
        fieldId: id,
        moduleId: field.module_id,
        label: field.definition.label,
      });
      pending.push(id);
    }
  }
  return output.sort((a, b) => a.fieldId.localeCompare(b.fieldId));
}

const readWorkflow = {
  ...readConfiguration,
  permission: "configuration.workflows.read",
  resourceKind: "workflow",
};

async function readVisibleWorkflowConsumers(
  tx: BusinessTransaction,
  fieldIds: readonly string[],
) {
  const rows = await tx.query<{
    workflow_version_id: string;
    field_id: string;
  }>(
    `SELECT dependency.workflow_version_id,dependency.field_id
     FROM op.workflow_field_dependencies AS dependency
     JOIN op.workflow_definition_versions AS version
       ON version.business_id=dependency.business_id AND version.id=dependency.workflow_version_id
     WHERE dependency.business_id=$1 AND dependency.field_id=ANY($2::text[])
       AND version.published_at IS NOT NULL AND version.superseded_at IS NULL
     ORDER BY dependency.workflow_version_id,dependency.field_id LIMIT 1025`,
    [tx.businessId, fieldIds],
  );
  if (rows.rows.length > 1024)
    throw new CommandFailure(422, "DEFINITION_LIMIT");
  const visible = new Map<string, boolean>();
  const consumers = [];
  for (const row of rows.rows) {
    if (!visible.has(row.workflow_version_id)) {
      const decision = await evaluateScopedBusinessOperation(
        tx,
        principal(tx),
        tx.businessId,
        readWorkflow,
        { resourceId: row.workflow_version_id },
        async (sql, businessId, id) => {
          const resource = await sql.query(
            "SELECT id FROM op.workflow_definition_versions WHERE business_id=$1 AND id=$2 AND published_at IS NOT NULL AND superseded_at IS NULL",
            [businessId, id],
          );
          return resource.rowCount === 1
            ? { businessId, resourceId: id, status: "published" }
            : undefined;
        },
      );
      visible.set(row.workflow_version_id, decision.allowed);
    }
    if (visible.get(row.workflow_version_id)) {
      consumers.push({
        workflowVersionId: row.workflow_version_id,
        fieldId: row.field_id,
      });
    }
  }
  return consumers;
}

export async function readConfigurationDiff(
  tx: BusinessTransaction,
  moduleId: string,
  whereUsed?: string,
) {
  const actor = principal(tx);
  const canRead = async (id: string, field?: string) =>
    (
      await evaluateScopedBusinessOperation(
        tx,
        actor,
        tx.businessId,
        readConfiguration,
        { resourceId: id, ...(field === undefined ? {} : { field }) },
        loadModule,
      )
    ).allowed;
  if (!(await canRead(moduleId))) throw new CommandFailure(403, "FORBIDDEN");
  await tx.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [
    "op:directory:" + tx.businessId,
  ]);
  if (!(await canRead(moduleId))) throw new CommandFailure(403, "FORBIDDEN");

  const draft = (
    await tx.query<Revision>(
      "SELECT revision,label FROM op.module_revisions WHERE business_id=$1 AND module_id=$2 ORDER BY revision DESC LIMIT 1",
      [tx.businessId, moduleId],
    )
  ).rows[0];
  const published = (
    await tx.query<Revision>(
      `SELECT snapshot.revision,snapshot.label FROM op.module_publications AS publication
       JOIN op.module_revisions AS snapshot USING (business_id,module_id,revision)
       WHERE publication.business_id=$1 AND publication.module_id=$2 ORDER BY publication.revision DESC LIMIT 1`,
      [tx.businessId, moduleId],
    )
  ).rows[0];
  if (!draft) throw new CommandFailure(403, "FORBIDDEN");

  const previous = await graphSnapshot(tx);
  const proposed = await graphSnapshot(tx, moduleId);
  const permitted = new Map<string, boolean>();
  async function visible(field: ConfigField) {
    if (!permitted.has(field.id))
      permitted.set(field.id, await canRead(field.module_id, field.id));
    return permitted.get(field.id)!;
  }
  if (whereUsed !== undefined) {
    const field =
      proposed.nodes.get(whereUsed) ?? previous.nodes.get(whereUsed);
    if (field?.module_id !== moduleId || !(await visible(field)))
      throw new CommandFailure(403, "FORBIDDEN");
    const oldConsumers = await visibleConsumers(previous, whereUsed, visible);
    const newConsumers = await visibleConsumers(proposed, whereUsed, visible);
    return {
      draftVersion: draft.revision,
      publishedVersion: published?.revision ?? null,
      fieldId: whereUsed,
      publishedConsumers: oldConsumers,
      draftConsumers: newConsumers,
      publishedWorkflows: await readVisibleWorkflowConsumers(tx, [
        whereUsed,
        ...oldConsumers.map((field) => field.fieldId),
      ]),
      draftWorkflows: await readVisibleWorkflowConsumers(tx, [
        whereUsed,
        ...newConsumers.map((field) => field.fieldId),
      ]),
    };
  }

  const changes = [];
  for (const field of proposed.nodes.values()) {
    if (field.module_id !== moduleId || !(await visible(field))) continue;
    const before = previous.nodes.get(field.id)?.definition;
    const after = field.definition;
    if (JSON.stringify(before) === JSON.stringify(after)) continue;
    changes.push({
      id: field.id,
      kind: field.kind,
      before: before
        ? { label: before.label, archived: before.archived }
        : null,
      after: { label: after.label, archived: after.archived },
    });
  }
  const warnings = [];
  for (const [fieldId, dependencies] of proposed.broken) {
    const field = proposed.nodes.get(fieldId)!;
    if (!(await visible(field))) continue;
    for (const dependencyId of dependencies) {
      const dependency =
        proposed.nodes.get(dependencyId) ?? previous.nodes.get(dependencyId);
      if (
        dependency &&
        (field.module_id === moduleId || dependency.module_id === moduleId) &&
        (await visible(dependency))
      )
        warnings.push({ fieldId, dependencyId });
    }
  }
  return {
    draftVersion: draft.revision,
    publishedVersion: published?.revision ?? null,
    label: draft.label,
    changes: changes.sort((a, b) => a.id.localeCompare(b.id)),
    warnings: warnings.sort(
      (left, right) =>
        left.fieldId.localeCompare(right.fieldId) ||
        left.dependencyId.localeCompare(right.dependencyId),
    ),
  };
}
