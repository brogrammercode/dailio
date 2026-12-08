import { saveRecordDraft } from "./operator-workspace.js";
import { releaseCustomerForm } from "./customer-forms.js";
import { retryWorkflowJob } from "../workflow/run-recovery.js";
import { workflowTaskCommands } from "../workflow/tasks.js";
import { saveWorkflowDraft } from "../workflow/workflow-draft.js";
import type { WorkflowCatalogue } from "../workflow/definition-validator.js";
import { activateModule, disableModule } from "./module-activation.js";
import { previewTemplate, applyTemplate } from "./templates.js";
import { publishModule, restoreModuleDraft } from "./publication.js";
import { runSyntheticPreview } from "./synthetic-preview.js";
import { saveRecordView } from "./record-queries.js";
import { addCalculation } from "./record-calculation.js";
import { addRelationship } from "./record-relationships.js";
import { createCustomRecord } from "./custom-records.js";
import { blankModuleCommand } from "./blank-module.js";
import { definitionCommands } from "./definition-commands.js";

export const configurationCommands = [
  blankModuleCommand,
  ...definitionCommands,
  createCustomRecord,
  addRelationship,
  addCalculation,
  saveRecordView,
  runSyntheticPreview,
  publishModule,
  restoreModuleDraft,
  previewTemplate,
  applyTemplate,
  activateModule,
  disableModule,
  ...workflowTaskCommands,
  retryWorkflowJob,
  saveRecordDraft,
  releaseCustomerForm,
];

export function configurationCommandCatalogue(workflows: WorkflowCatalogue) {
  return [...configurationCommands, saveWorkflowDraft(workflows)];
}
