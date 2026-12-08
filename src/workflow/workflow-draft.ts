import { evaluateScopedBusinessOperation } from "../business/business-authority-resolver.js";
import { loadModule } from "../configuration/definition-registry.js";
import { configurationLabel } from "../configuration/definition-commands.js";
import { principal } from "../configuration/record-relationships.js";
import { allocatePlatformId } from "../platform/id-allocator.js";
import {
  CommandFailure,
  objectInput,
  type ProtectedCommand,
} from "../platform/protected-commands.js";
import {
  checkAutomaticRecursion,
  compileWorkflow,
  type CompiledWorkflow,
  type WorkflowCatalogue,
} from "./definition-validator.js";

export function saveWorkflowDraft(
  catalogue: WorkflowCatalogue,
): ProtectedCommand {
  return {
    id: "configuration.workflow.draft@1",
    permission: "configuration.workflows.edit-draft",
    resourceKind: "module",
    allowedCallers: ["operator"],
    requiresRecord: true,
    loadRecord: loadModule,
    authorizationFields() {
      return [];
    },
    parse(raw) {
      const input = objectInput(raw);
      if (Object.keys(input).length !== 2)
        throw new CommandFailure(422, "WORKFLOW_DEFINITION_INVALID");
      const compiled = compileWorkflow(input.definition, catalogue);
      return {
        label: configurationLabel(input.label),
        compiled: { ...compiled },
      };
    },
    async execute(tx, { resourceId, expectedVersion, effectId, input }) {
      if (!resourceId || expectedVersion === undefined)
        throw new CommandFailure(422, "WORKFLOW_DEFINITION_INVALID");
      const definition = input.compiled as unknown as CompiledWorkflow;
      const decisions = new Set<string>();
      const fields = new Set<string>();
      for (const node of definition.nodes) {
        if (node.kind !== "command") continue;
        const descriptor = catalogue.commands.get(node.commandId)!;
        if (!decisions.has(descriptor.designPermission)) {
          const decision = await evaluateScopedBusinessOperation(
            tx,
            principal(tx),
            tx.businessId,
            {
              permission: descriptor.designPermission,
              resourceKind: "module",
              requiresRecord: true,
              allowedCallers: ["operator"],
            },
            { resourceId },
            loadModule,
          );
          if (!decision.allowed) throw new CommandFailure(403, "FORBIDDEN");
          decisions.add(descriptor.designPermission);
        }
        for (const field of node.fields) fields.add(field);
      }
      for (const field of fields) {
        const decision = await evaluateScopedBusinessOperation(
          tx,
          principal(tx),
          tx.businessId,
          {
            permission: "configuration.fields.read",
            resourceKind: "module",
            requiresRecord: true,
            allowedCallers: ["operator"],
          },
          { resourceId, field },
          loadModule,
        );
        if (!decision.allowed) throw new CommandFailure(403, "FORBIDDEN");
      }
      if (fields.size) {
        const known = await tx.query(
          `SELECT field.id FROM op.module_fields AS field JOIN op.module_revisions AS draft
             ON draft.business_id=field.business_id AND draft.module_id=field.module_id
           WHERE field.business_id=$1 AND field.module_id=$2 AND draft.revision=$3 AND field.id=ANY($4::text[])
             AND (draft.fields -> field.id ->> 'archived')::boolean=false`,
          [tx.businessId, resourceId, expectedVersion, [...fields]],
        );
        if (known.rowCount !== fields.size)
          throw new CommandFailure(422, "WORKFLOW_FIELD_UNAVAILABLE");
      }
      const workflows = (
        await tx.query<Pick<CompiledWorkflow, "trigger" | "emits">>(
          `SELECT draft.trigger_key AS trigger,draft.emitted_keys AS emits
         FROM op.workflow_graph_drafts AS draft
         JOIN op.workflow_definition_versions AS version ON version.business_id=draft.business_id AND version.graph_draft_id=draft.id
         WHERE draft.business_id=$1 AND version.published_at IS NOT NULL AND version.superseded_at IS NULL LIMIT 1025`,
          [tx.businessId],
        )
      ).rows;
      if (workflows.length > 1024)
        throw new CommandFailure(422, "WORKFLOW_GRAPH_LIMIT");
      checkAutomaticRecursion(definition, workflows);
      const id = await allocatePlatformId(tx);
      await tx.query(
        `INSERT INTO op.workflow_graph_drafts(id,business_id,module_id,module_revision,author_id,effect_id,label,trigger_key,emitted_keys,definition,field_ids)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11)`,
        [
          id,
          tx.businessId,
          resourceId,
          expectedVersion,
          tx.actorId,
          effectId,
          input.label,
          definition.trigger,
          definition.emits,
          JSON.stringify(definition),
          [...fields].sort(),
        ],
      );
      return {
        id,
        moduleId: resourceId,
        moduleRevision: expectedVersion,
        state: "validated-draft",
      };
    },
  };
}
