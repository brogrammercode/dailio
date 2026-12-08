import { evaluateScopedBusinessOperation } from "../business/business-authority-resolver.js";
import type { BusinessTransaction } from "../platform/business-transaction.js";
import { allocatePlatformId } from "../platform/id-allocator.js";
import { isPlatformId } from "../platform/platform-id.js";
import {
  CommandFailure,
  objectInput,
  type ProtectedCommand,
} from "../platform/protected-commands.js";
import {
  configurationLabel,
  configurationResourceKind,
} from "./definition-commands.js";
import { loadModule } from "./definition-registry.js";
import { fieldValue, rejectField } from "./field-values.js";
import { loadRecord, principal, recordRead } from "./record-relationships.js";
import {
  calculate,
  calculationInputType,
  inferCalculationType,
  parseCalculation,
  type CalculationValue,
  type Expression,
} from "./calculations.js";

interface FieldDefinition {
  readonly id: string;
  readonly kind: string;
  readonly expression: Expression | null;
  readonly result_type: CalculationValue["type"] | null;
}

const readDefinitionField = {
  permission: "configuration.fields.read",
  resourceKind: configurationResourceKind,
  requiresRecord: true,
  allowedCallers: ["operator"],
} as const;

async function authorizeDefinitionField(
  tx: BusinessTransaction,
  moduleId: string,
  field: string,
) {
  const decision = await evaluateScopedBusinessOperation(
    tx,
    principal(tx),
    tx.businessId,
    readDefinitionField,
    { resourceId: moduleId, field },
    loadModule,
  );
  if (!decision.allowed) throw new CommandFailure(403, "FORBIDDEN");
}

export const addCalculation: ProtectedCommand = {
  id: "configuration.calculation.add@1",
  permission: "configuration.calculations.create",
  resourceKind: configurationResourceKind,
  requiresRecord: true,
  allowedCallers: ["operator"],
  loadRecord: loadModule,
  parse(raw) {
    const input = objectInput(raw);
    if (Object.keys(input).length !== 3 || !isPlatformId(input.recordTypeId))
      return rejectField();
    return {
      recordTypeId: input.recordTypeId,
      label: configurationLabel(input.label),
      expression: parseCalculation(input.expression),
    };
  },
  async execute(tx, { resourceId, expectedVersion, input, effectId }) {
    if (!resourceId || expectedVersion === undefined) return rejectField();
    const recordTypeId = String(input.recordTypeId);
    const type = await tx.query(
      "SELECT id FROM op.custom_record_types WHERE business_id=$1 AND module_id=$2 AND id=$3",
      [tx.businessId, resourceId, recordTypeId],
    );
    if (type.rowCount !== 1) throw new CommandFailure(403, "FORBIDDEN");
    const definitions = await readFieldDefinitions(
      tx,
      resourceId,
      recordTypeId,
      expectedVersion,
    );
    const expression = input.expression as unknown as Expression;
    const resultType = await inferCalculationType(expression, {
      async field(id) {
        await authorizeDefinitionField(tx, resourceId, id);
        const definition = definitions.get(id);
        return definition
          ? (definition.result_type ?? calculationInputType(definition.kind))
          : undefined;
      },
      async related(relationshipId, fieldId) {
        await authorizeDefinitionField(tx, resourceId, relationshipId);
        if (definitions.get(relationshipId)?.kind !== "relationship")
          return undefined;
        const target = (
          await tx.query<{
            module_id: string;
            type_id: string;
            revision: number;
          }>(
            `SELECT type.module_id,type.id AS type_id,snapshot.revision
             FROM op.module_relationships AS link
             JOIN op.custom_record_types AS type ON type.business_id=link.business_id AND type.id=link.target_type_id
             JOIN op.module_revisions AS snapshot ON snapshot.business_id=type.business_id AND snapshot.module_id=type.module_id
             WHERE link.business_id=$1 AND link.field_id=$2 ORDER BY snapshot.revision DESC LIMIT 1`,
            [tx.businessId, relationshipId],
          )
        ).rows[0];
        if (!target) return undefined;
        if (!fieldId) return "decimal";
        await authorizeDefinitionField(tx, target.module_id, fieldId);
        const fields = await readFieldDefinitions(
          tx,
          target.module_id,
          target.type_id,
          target.revision,
        );
        const definition = fields.get(fieldId);
        return definition ? calculationInputType(definition.kind) : undefined;
      },
    });

    const fieldId = await allocatePlatformId(tx);
    await tx.query(
      "INSERT INTO op.module_fields (id,business_id,module_id,record_type_id,kind) VALUES ($1,$2,$3,$4,'calculated')",
      [fieldId, tx.businessId, resourceId, recordTypeId],
    );
    const version = expectedVersion + 1;
    await tx.query(
      `INSERT INTO op.module_revisions (business_id,module_id,revision,label,created_by,changed_by,effect_id,change_kind,target_field_id,fields,stages)
       SELECT business_id,module_id,$4,label,created_by,$5,$6,'field_added',$7,jsonb_set(fields,ARRAY[$7::text],$8::jsonb,true),stages
       FROM op.module_revisions WHERE business_id=$1 AND module_id=$2 AND revision=$3`,
      [
        tx.businessId,
        resourceId,
        expectedVersion,
        version,
        tx.actorId,
        effectId,
        fieldId,
        JSON.stringify({
          label: input.label,
          archived: false,
          required: false,
          unique: false,
          expression,
          resultType,
        }),
      ],
    );
    return { id: resourceId, version, fieldId, resultType };
  },
};

export async function readFieldDefinitions(
  tx: BusinessTransaction,
  moduleId: string,
  typeId: string,
  revision: number,
) {
  const rows = (
    await tx.query<FieldDefinition>(
      `SELECT field.id,field.kind,revision.fields -> field.id -> 'expression' AS expression,
              revision.fields -> field.id ->> 'resultType' AS result_type
       FROM op.module_revisions AS revision
       JOIN op.module_fields AS field ON field.business_id=revision.business_id AND field.module_id=revision.module_id
       WHERE revision.business_id=$1 AND revision.module_id=$2 AND field.record_type_id=$3 AND revision.revision=$4
         AND (revision.fields -> field.id ->> 'archived')::boolean=false`,
      [tx.businessId, moduleId, typeId, revision],
    )
  ).rows;
  return new Map(rows.map((row) => [row.id, row]));
}

interface CalculationRecord {
  readonly id: string;
  readonly module_id: string;
  readonly record_type_id: string;
  readonly revision: number;
}

export async function readRecordCalculation(
  tx: BusinessTransaction,
  recordId: string,
  fieldId: string,
) {
  const actor = principal(tx);
  async function allowed(id: string, field?: string) {
    return (
      await evaluateScopedBusinessOperation(
        tx,
        actor,
        tx.businessId,
        recordRead,
        { resourceId: id, ...(field === undefined ? {} : { field }) },
        loadRecord,
      )
    ).allowed;
  }
  if (!(await allowed(recordId, fieldId)))
    throw new CommandFailure(403, "FORBIDDEN");
  const record = (
    await tx.query<CalculationRecord>(
      "SELECT id,module_id,record_type_id,revision FROM op.custom_records WHERE business_id=$1 AND id=$2",
      [tx.businessId, recordId],
    )
  ).rows[0];
  if (!record) throw new CommandFailure(403, "FORBIDDEN");
  const definitions = await readFieldDefinitions(
    tx,
    record.module_id,
    record.record_type_id,
    record.revision,
  );
  if (!definitions.get(fieldId)?.expression)
    throw new CommandFailure(403, "FORBIDDEN");

  const expressions = new Map<string, Expression>();
  for (const definition of definitions.values()) {
    if (definition.expression)
      expressions.set(definition.id, definition.expression);
  }
  return calculate(fieldId, expressions, {
    canRead: (input) => allowed(recordId, input),
    async field(id) {
      const definition = definitions.get(id);
      return definition
        ? readScalar(tx, recordId, id, definition.kind)
        : undefined;
    },
    async related(relationshipId, relatedFieldId) {
      if (
        definitions.get(relationshipId)?.kind !== "relationship" ||
        !(await allowed(recordId, relationshipId))
      )
        return undefined;
      const targets = (
        await tx.query<{ target_record_id: string; kind: string | null }>(
          `SELECT link.target_record_id,field.kind
           FROM op.custom_record_links AS link
           JOIN op.custom_records AS target ON target.business_id=link.business_id AND target.id=link.target_record_id
           JOIN op.module_revisions AS snapshot ON snapshot.business_id=target.business_id AND snapshot.module_id=target.module_id AND snapshot.revision=target.revision
           LEFT JOIN op.module_fields AS field ON field.business_id=target.business_id AND field.module_id=target.module_id
             AND field.record_type_id=target.record_type_id AND field.id=$4 AND (snapshot.fields -> field.id ->> 'archived')::boolean=false
           WHERE link.business_id=$1 AND link.source_record_id=$2 AND link.field_id=$3 ORDER BY link.id LIMIT 33`,
          [tx.businessId, recordId, relationshipId, relatedFieldId ?? null],
        )
      ).rows;
      const values: CalculationValue[] = [];
      for (const target of targets) {
        if (!(await allowed(target.target_record_id, relatedFieldId))) continue;
        if (relatedFieldId === undefined) {
          values.push({ type: "decimal", value: "1" });
        } else if (target.kind) {
          const value = await readScalar(
            tx,
            target.target_record_id,
            relatedFieldId,
            target.kind,
          );
          if (value) values.push(value);
        }
      }
      return values;
    },
  });
}

async function readScalar(
  tx: BusinessTransaction,
  recordId: string,
  fieldId: string,
  kind: string,
) {
  const type = calculationInputType(kind);
  if (!type) return undefined;
  const raw = (
    await tx.query<{ value: unknown }>(
      "SELECT values -> $3::text AS value FROM op.custom_records WHERE business_id=$1 AND id=$2",
      [tx.businessId, recordId, fieldId],
    )
  ).rows[0]?.value;
  return raw === null || raw === undefined
    ? undefined
    : { type, value: fieldValue(kind, raw) };
}
