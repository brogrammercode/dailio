import { allocatePlatformId } from "../platform/id-allocator.js";
import { isPlatformId } from "../platform/platform-id.js";
import {
  CommandFailure,
  objectInput,
  type CommandInput,
  type ProtectedCommand,
} from "../platform/protected-commands.js";
import {
  configurationLabel,
  configurationResourceKind,
} from "./definition-commands.js";
import { loadModule } from "./definition-registry.js";
import {
  fieldValue,
  rejectField,
  type FieldRules,
  type ScalarFieldValue,
} from "./field-values.js";

const outcomes = ["accepted", "denied", "invalid"] as const;
type Outcome = (typeof outcomes)[number];
type ProviderOutcome = "succeeded" | "failed" | "uncertain";
type SimulatedEffect = {
  provider: "payment" | "notification";
  dueAt: string;
  response: ProviderOutcome;
  expected: ProviderOutcome | "pending" | "not-run";
};

function fixtureTime(value: unknown): string {
  if (
    typeof value !== "string" ||
    !/^[1-9][0-9]{3}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z$/u.test(
      value,
    )
  )
    return rejectField();
  const milliseconds = Date.parse(value);
  if (
    !Number.isFinite(milliseconds) ||
    new Date(milliseconds).toISOString().replace(".000Z", "Z") !== value
  )
    return rejectField();
  return value;
}

function providerFixtures(raw: unknown): readonly SimulatedEffect[] {
  if (!Array.isArray(raw) || raw.length > 8) return rejectField();
  return raw.map((item: unknown) => {
    const effect = objectInput(item);
    const { provider, response, expected } = effect;
    if (
      Object.keys(effect).length !== 4 ||
      (provider !== "payment" && provider !== "notification") ||
      !isProviderOutcome(response) ||
      (expected !== "pending" &&
        expected !== "not-run" &&
        !isProviderOutcome(expected))
    )
      return rejectField();
    return { provider, dueAt: fixtureTime(effect.dueAt), response, expected };
  });
}

function isProviderOutcome(value: unknown): value is ProviderOutcome {
  return value === "succeeded" || value === "failed" || value === "uncertain";
}

export function simulatePreviewEffects(
  clock: string,
  recordOutcome: Outcome,
  effects: readonly SimulatedEffect[],
) {
  return effects.map(({ provider, dueAt, response, expected }) => {
    const outcome =
      recordOutcome !== "accepted"
        ? "not-run"
        : dueAt > clock
          ? "pending"
          : response;
    return { provider, outcome, passed: expected === outcome };
  });
}

interface PreviewField {
  readonly id: string;
  readonly kind: string;
  readonly rules: FieldRules;
}

export const runSyntheticPreview: ProtectedCommand = {
  id: "configuration.preview.run@1",
  permission: "configuration.preview",
  resourceKind: configurationResourceKind,
  requiresRecord: true,
  allowedCallers: ["operator", "representative"],
  representativeScope: "configuration.preview",
  loadRecord: loadModule,
  authorizationFields(input) {
    return [
      ...Object.keys(input.values as CommandInput),
      ...(input.stageId ? ["stage"] : []),
      ...(Array.isArray(input.effects) && input.effects.length
        ? ["provider-effects"]
        : []),
    ];
  },
  parse(raw) {
    const input = objectInput(raw);
    const keys = [
      "synthetic",
      "label",
      "recordTypeId",
      "stageId",
      "values",
      "persona",
      "expected",
      "simulatedAt",
      "effects",
    ];
    if (
      Object.keys(input).some((key) => !keys.includes(key)) ||
      input.synthetic !== true ||
      !isPlatformId(input.recordTypeId) ||
      (input.stageId !== undefined && !isPlatformId(input.stageId)) ||
      (input.persona !== "editor" && input.persona !== "no-access") ||
      !outcomes.some((outcome) => outcome === input.expected)
    )
      return rejectField();
    const simulatedAt = fixtureTime(input.simulatedAt);
    const effects = providerFixtures(input.effects ?? []);
    const values = Object.entries(objectInput(input.values));
    if (
      values.length > 32 ||
      !values.every(
        ([id, value]) =>
          isPlatformId(id) &&
          ((typeof value === "string" &&
            value.length <= 4096 &&
            !value.includes("\0")) ||
            typeof value === "boolean" ||
            isSyntheticAmount(value)),
      )
    )
      return rejectField();
    return {
      label: configurationLabel(input.label),
      recordTypeId: input.recordTypeId,
      persona: input.persona,
      expected: String(input.expected),
      simulatedAt,
      effects,
      values: Object.fromEntries(values) as Record<string, ScalarFieldValue>,
      ...(input.stageId ? { stageId: input.stageId } : {}),
    };
  },
  async execute(tx, { resourceId, expectedVersion, effectId, input }) {
    const snapshot = (
      await tx.query<{ stages: readonly { id: string }[] }>(
        `SELECT snapshot.stages FROM op.module_revisions AS snapshot
         JOIN op.custom_record_types AS type USING (business_id,module_id)
         WHERE snapshot.business_id=$1 AND snapshot.module_id=$2 AND snapshot.revision=$3 AND type.id=$4`,
        [tx.businessId, resourceId, expectedVersion, input.recordTypeId],
      )
    ).rows[0];
    if (!snapshot) throw new CommandFailure(403, "FORBIDDEN");
    const fields = (
      await tx.query<PreviewField>(
        `SELECT field.id,field.kind,snapshot.fields -> field.id AS rules
         FROM op.module_revisions AS snapshot
         JOIN op.module_fields AS field USING (business_id,module_id)
         WHERE snapshot.business_id=$1 AND snapshot.module_id=$2 AND snapshot.revision=$3 AND field.record_type_id=$4
           AND (snapshot.fields -> field.id ->> 'archived')::boolean = false`,
        [tx.businessId, resourceId, expectedVersion, input.recordTypeId],
      )
    ).rows;
    const stageId = input.stageId ?? snapshot.stages[0]?.id;
    const validStage =
      stageId === undefined || snapshot.stages.some(({ id }) => id === stageId);
    const outcome =
      input.persona === "no-access"
        ? "denied"
        : classifyInput(
            fields,
            input.values as CommandInput,
            validStage,
            typeof stageId === "string" ? stageId : undefined,
          );
    const simulatedAt = String(input.simulatedAt);
    const effects = simulatePreviewEffects(
      simulatedAt,
      outcome,
      input.effects as unknown as readonly SimulatedEffect[],
    );
    const passed =
      input.expected === outcome && effects.every((effect) => effect.passed);
    const id = await allocatePlatformId(tx);
    // Only synthetic scenario evidence is persisted. Operational repositories and provider ports are absent.
    await tx.query(
      `INSERT INTO op.preview_scenarios (id,business_id,module_id,revision,record_type_id,actor_id,scenario,simulated_at,expected,outcome,effect_id,passed,simulated_effects,scenario_label)
       VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9,$10,$11,$12,$13::jsonb,$14)`,
      [
        id,
        tx.businessId,
        resourceId,
        expectedVersion,
        input.recordTypeId,
        tx.actorId,
        JSON.stringify(input),
        input.simulatedAt,
        input.expected,
        outcome,
        effectId,
        passed,
        JSON.stringify(effects),
        input.label,
      ],
    );
    return {
      id,
      definitionVersion: expectedVersion,
      simulatedAt,
      outcome,
      effects,
      passed,
    };
  },
};

function classifyInput(
  fields: readonly PreviewField[],
  values: CommandInput,
  stageIsValid: boolean,
  stageId?: string,
): Outcome {
  if (
    !stageIsValid ||
    Object.keys(values).some((id) => !fields.some((field) => field.id === id))
  )
    return "invalid";
  try {
    for (const field of fields) {
      const value = values[field.id] ?? field.rules.defaultValue;
      if (value === undefined) {
        if (
          field.rules.required ||
          (stageId && field.rules.requiredIn?.includes(stageId))
        )
          return "invalid";
      } else {
        fieldValue(field.kind, value);
      }
    }
    return "accepted";
  } catch (error) {
    if (error instanceof CommandFailure) return "invalid";
    throw error;
  }
}

function isSyntheticAmount(value: unknown) {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.keys(value).length === 2 &&
    "currency" in value &&
    "minorUnits" in value &&
    value.currency === "INR" &&
    typeof value.minorUnits === "string" &&
    /^-?[0-9]{1,19}$/u.test(value.minorUnits)
  );
}
