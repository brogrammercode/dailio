import type { BusinessTransaction } from "../platform/business-transaction.js";
import {
  objectInput,
  type ProtectedCommand,
  type CommandInput,
} from "../platform/protected-commands.js";
import { allocatePlatformId } from "../platform/id-allocator.js";
import {
  configurationLabel,
  configurationResourceKind,
} from "./definition-commands.js";
import {
  fieldValue,
  rejectField,
  simpleFieldKinds,
  type FieldRules,
  type SimpleFieldKind,
} from "./field-values.js";

interface DraftField extends FieldRules {
  readonly label: string;
  readonly kind: SimpleFieldKind;
}

export const blankModuleCommand: ProtectedCommand = {
  id: "configuration.module.create@1",
  permission: "configuration.modules.create",
  resourceKind: configurationResourceKind,
  requiresRecord: false,
  allowedCallers: ["operator", "representative"],
  representativeScope: "configuration.edit-draft",
  parse(raw) {
    const input = objectInput(raw);
    const { label, recordTypeLabel, fields, stages = [] } = input;
    if (
      Object.keys(input).some(
        (key) =>
          !["label", "recordTypeLabel", "fields", "stages"].includes(key),
      ) ||
      !Array.isArray(fields) ||
      fields.length > 32 ||
      !Array.isArray(stages) ||
      stages.length > 16
    )
      return rejectField();
    const stageLabels = stages.map(configurationLabel);
    if (new Set(stageLabels).size !== stageLabels.length) return rejectField();

    const definitions = fields.map((candidate: unknown) => {
      const field = objectInput(candidate);
      const { kind, required = false, unique = false, requiredIn = [] } = field;
      if (
        Object.keys(field).some(
          (key) =>
            ![
              "label",
              "kind",
              "required",
              "unique",
              "requiredIn",
              "defaultValue",
            ].includes(key),
        ) ||
        typeof kind !== "string" ||
        !simpleFieldKinds.some((value) => value === kind) ||
        typeof required !== "boolean" ||
        typeof unique !== "boolean" ||
        !Array.isArray(requiredIn) ||
        requiredIn.length > stageLabels.length ||
        requiredIn.some(
          (stage) => typeof stage !== "string" || !stageLabels.includes(stage),
        ) ||
        new Set(requiredIn).size !== requiredIn.length ||
        (kind === "long-text" && unique)
      )
        return rejectField();
      return {
        label: configurationLabel(field.label),
        kind,
        required,
        unique,
        requiredIn: (requiredIn as string[]).slice().sort(),
        ...(Object.hasOwn(field, "defaultValue")
          ? { defaultValue: fieldValue(kind, field.defaultValue) }
          : {}),
      };
    });
    return {
      label: configurationLabel(label),
      recordTypeLabel: configurationLabel(recordTypeLabel),
      fields: definitions,
      stages: stageLabels,
    };
  },
  execute(tx, { effectId, input }) {
    return createModuleDraft(tx, input, effectId);
  },
};

export async function createModuleDraft(
  tx: BusinessTransaction,
  input: CommandInput,
  effectId: string,
) {
  const moduleId = await allocatePlatformId(tx);
  const recordTypeId = await allocatePlatformId(tx);
  const stages = new Map<string, string>();
  for (const label of input.stages as readonly string[])
    stages.set(label, await allocatePlatformId(tx));

  await tx.query(
    "INSERT INTO op.config_modules (id,business_id) VALUES ($1,$2)",
    [moduleId, tx.businessId],
  );
  await tx.query(
    "INSERT INTO op.custom_record_types (id,business_id,module_id,label) VALUES ($1,$2,$3,$4)",
    [recordTypeId, tx.businessId, moduleId, input.recordTypeLabel],
  );

  const draftFields = input.fields as unknown as readonly DraftField[];
  const fields = [];
  const snapshot = Object.create(null) as Record<
    string,
    FieldRules & { label: string; archived: boolean }
  >;
  for (const {
    label,
    kind,
    required,
    requiredIn,
    unique,
    defaultValue,
  } of draftFields) {
    const id = await allocatePlatformId(tx);
    await tx.query(
      "INSERT INTO op.module_fields (id,business_id,module_id,record_type_id,kind) VALUES ($1,$2,$3,$4,$5)",
      [id, tx.businessId, moduleId, recordTypeId, kind],
    );
    fields.push({ id, label, kind });
    snapshot[id] = {
      label,
      archived: false,
      required,
      unique,
      requiredIn: requiredIn.map((stage) => stages.get(stage)!),
      ...(defaultValue === undefined ? {} : { defaultValue }),
    };
  }
  const stageList = [...stages].map(([label, id]) => ({ id, label }));
  await tx.query(
    `INSERT INTO op.module_revisions (business_id,module_id,revision,label,created_by,changed_by,effect_id,change_kind,fields,stages)
       VALUES ($1,$2,1,$3,$4,$4,$5,'module_created',$6::jsonb,$7::jsonb)`,
    [
      tx.businessId,
      moduleId,
      input.label,
      tx.actorId,
      effectId,
      JSON.stringify(snapshot),
      JSON.stringify(stageList),
    ],
  );
  return {
    id: moduleId,
    recordTypeId,
    version: 1,
    fields,
    stages: stageList,
  };
}
