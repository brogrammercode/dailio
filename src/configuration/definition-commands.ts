import {
  CommandFailure,
  objectInput,
  type ProtectedCommand,
} from "../platform/protected-commands.js";
import { isPlatformId } from "../platform/platform-id.js";
import { loadModule, reviseField } from "./definition-registry.js";

export const configurationResourceKind = "module";
export const configurationPermissions = {
  renameField: "configuration.fields.rename",
  archiveField: "configuration.fields.archive",
} as const;

const fieldChanges = [
  { name: "rename", permission: configurationPermissions.renameField },
  { name: "archive", permission: configurationPermissions.archiveField },
] as const;

export const definitionCommands: readonly ProtectedCommand[] = fieldChanges.map(
  ({ name, permission }): ProtectedCommand => ({
    id: `configuration.field.${name}@1`,
    permission,
    resourceKind: configurationResourceKind,
    requiresRecord: true,
    allowedCallers: ["operator", "representative"],
    representativeScope: "configuration.edit-draft",
    loadRecord: loadModule,
    authorizationFields(input) {
      return [String(input.fieldId)];
    },
    parse(raw) {
      const input = objectInput(raw);
      if (
        Object.keys(input).length !== (name === "rename" ? 2 : 1) ||
        !isPlatformId(input.fieldId)
      )
        throw new CommandFailure(422, "VALIDATION_FAILED");
      if (name === "archive") return { fieldId: input.fieldId };
      return { fieldId: input.fieldId, label: configurationLabel(input.label) };
    },
    execute(tx, request) {
      const { resourceId, expectedVersion, effectId, input } = request;
      if (resourceId === undefined || expectedVersion === undefined)
        throw new CommandFailure(422, "VALIDATION_FAILED");
      return reviseField(tx, {
        moduleId: resourceId,
        version: expectedVersion,
        fieldId: String(input.fieldId),
        effectId,
        ...(typeof input.label === "string" ? { label: input.label } : {}),
      });
    },
  }),
);

export function configurationLabel(raw: unknown): string {
  if (typeof raw !== "string")
    throw new CommandFailure(422, "VALIDATION_FAILED");
  const label = raw.trim();
  if (!label || label.length > 120 || /[\u0000-\u001f\u007f]/u.test(label))
    throw new CommandFailure(422, "VALIDATION_FAILED");
  return label;
}
