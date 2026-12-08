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
];
