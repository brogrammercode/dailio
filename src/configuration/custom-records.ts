import { moduleReadiness } from "./module-readiness.js";
import { parseMediaDeclarations } from "../media/media-content.js";
import { reserveSavedAttachments } from "../media/record-media.js";
import { lockPublicationScopes } from "../platform/publication-locks.js";
import {
  storeRelationshipLinks,
  verifyRelationshipTargets,
  type Relationship,
} from "./record-relationships.js";
import type { ReadOnlyQueries } from "../business/business-authority-resolver.js";
import { directoryDigest } from "../business/directory-command.js";
import { allocatePlatformId } from "../platform/id-allocator.js";
import { isPlatformId } from "../platform/platform-id.js";
import {
  CommandFailure,
  objectInput,
  type CommandInput,
  type ProtectedCommand,
} from "../platform/protected-commands.js";
import {
  fieldValue,
  rejectField,
  type FieldRules,
  type ScalarFieldValue,
} from "./field-values.js";

export async function loadActiveType(
  sql: ReadOnlyQueries,
  businessId: string,
  id: string,
) {
  return (
    await sql.query<{
      module_id: string;
      revision: number;
      stages: readonly { id: string }[];
    }>(
      `SELECT type.module_id,active.revision,snapshot.stages
       FROM op.custom_record_types AS type
       JOIN op.businesses AS business ON business.id=type.business_id AND business.status='active'
       JOIN op.module_activations AS active USING (business_id,module_id)
       JOIN op.module_revisions AS snapshot USING (business_id,module_id,revision)
       WHERE type.business_id=$1 AND type.id=$2 AND active.disabled_at IS NULL`,
      [businessId, id],
    )
  ).rows[0];
}

interface PublishedField {
  readonly id: string;
  readonly kind: string;
  readonly rules: FieldRules;
  readonly target_type_id: string | null;
  readonly cardinality: Relationship["cardinality"] | null;
}

export const createCustomRecord: ProtectedCommand = {
  id: "custom-record.create@1",
  lockMode: "effect",
  async lockScope(tx, resourceId) {
    if (!resourceId) return rejectField();
    const current = await loadActiveType(tx, tx.businessId, resourceId);
    if (current)
      await lockPublicationScopes(tx, tx.businessId, "module", [
        current.module_id,
      ]);
  },
  permission: "custom.records.create",
  resourceKind: "custom-record-type",
  requiresRecord: true,
  allowedCallers: ["operator"],
  authorizationFields(input) {
    return [
      ...Object.keys(input.values as CommandInput),
      ...(input.stageId === undefined ? [] : ["stage"]),
    ];
  },
  async loadRecord(sql, businessId, id) {
    const row = await loadActiveType(sql, businessId, id);
    return (
      row && {
        businessId,
        resourceId: id,
        version: row.revision,
        status: "active",
      }
    );
  },
  parse(raw) {
    const input = objectInput(raw);
    if (
      Object.keys(input).some(
        (key) => !["values", "stageId", "attachments"].includes(key),
      )
    )
      return rejectField();
    const values = Object.entries(objectInput(input.values));
    if (values.length > 32 || values.some(([key]) => !isPlatformId(key)))
      return rejectField();
    const parsed = Object.fromEntries(
      values.map(([id, value]) => [id, valueEnvelope(value)]),
    );
    if (Object.hasOwn(input, "stageId") && !isPlatformId(input.stageId))
      return rejectField();
    return {
      values: parsed,
      ...(input.stageId === undefined
        ? {}
        : { stageId: String(input.stageId) }),
      ...(input.attachments === undefined
        ? {}
        : {
            attachments: parseMediaDeclarations(input.attachments).map(
              (file) => ({ ...file }),
            ),
          }),
    };
  },
  async execute(tx, { resourceId, expectedVersion, input, effectId }) {
    if (!resourceId) return rejectField();
    const active = await loadActiveType(tx, tx.businessId, resourceId);
    if (!active || active.revision !== expectedVersion)
      throw new CommandFailure(412, "VERSION_CONFLICT");
    const readiness = await moduleReadiness(
      tx,
      tx.businessId,
      active.module_id,
      active.revision,
    );
    if (!Object.values(readiness).every(Boolean))
      throw new CommandFailure(409, "MODULE_NOT_READY");
    const stageId = input.stageId ?? active.stages[0]?.id ?? null;
    if (
      stageId !== null &&
      !active.stages.some((stage) => stage.id === stageId)
    )
      return rejectField();

    const allowed = (
      await tx.query<PublishedField>(
        `SELECT field.id,field.kind,snapshot.fields -> field.id AS rules,relationship.target_type_id,relationship.cardinality
         FROM op.module_revisions AS snapshot
         JOIN op.module_fields AS field ON field.business_id=snapshot.business_id AND field.module_id=snapshot.module_id
         LEFT JOIN op.module_relationships AS relationship
           ON relationship.business_id=field.business_id AND relationship.field_id=field.id
         WHERE snapshot.business_id=$1 AND snapshot.module_id=$2 AND snapshot.revision=$3
           AND field.record_type_id=$4 AND (snapshot.fields -> field.id ->> 'archived')::boolean = false
         ORDER BY field.id`,
        [tx.businessId, active.module_id, active.revision, resourceId],
      )
    ).rows;
    const typed = new Map<string, ScalarFieldValue>();
    const supplied = input.values as CommandInput;
    if (
      Object.keys(supplied).some((key) => !allowed.some(({ id }) => id === key))
    )
      return rejectField();
    const links: { definition: Relationship; targets: readonly string[] }[] =
      [];
    for (const { id, kind, rules, target_type_id, cardinality } of allowed) {
      const raw = supplied[id] ?? rules.defaultValue;
      const required =
        rules.required ||
        (typeof stageId === "string" && rules.requiredIn?.includes(stageId));
      if (kind === "relationship") {
        if (!target_type_id || !cardinality) return rejectField();
        const definition = {
          fieldId: id,
          targetTypeId: target_type_id,
          cardinality,
        };
        const targets = await verifyRelationshipTargets(
          tx,
          definition,
          raw ?? [],
        );
        if (required && targets.length === 0) return rejectField();
        links.push({ definition, targets });
      } else if (raw !== undefined) {
        typed.set(id, fieldValue(kind, raw));
      } else if (required) return rejectField();
    }

    const id = await allocatePlatformId(tx);
    await tx.query(
      `INSERT INTO op.custom_records (id,business_id,module_id,record_type_id,revision,stage_id,values,created_by,effect_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9)`,
      [
        id,
        tx.businessId,
        active.module_id,
        resourceId,
        active.revision,
        stageId,
        JSON.stringify(Object.fromEntries(typed)),
        tx.actorId,
        effectId,
      ],
    );
    for (const { id: fieldId, rules } of allowed) {
      const value = typed.get(fieldId);
      if (!rules.unique || value === undefined) continue;
      const claimed = await tx.query(
        `INSERT INTO op.custom_unique_values (business_id,module_id,record_type_id,field_id,value_digest,record_id)
         VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING`,
        [
          tx.businessId,
          active.module_id,
          resourceId,
          fieldId,
          directoryDigest(JSON.stringify(value)),
          id,
        ],
      );
      if (claimed.rowCount !== 1)
        throw new CommandFailure(409, "FIELD_VALUE_CONFLICT");
    }
    for (const { definition, targets } of links) {
      await storeRelationshipLinks(
        tx,
        {
          moduleId: active.module_id,
          typeId: resourceId,
          recordId: id,
          revision: active.revision,
        },
        definition,
        targets,
      );
    }
    return {
      id,
      ...(input.attachments === undefined
        ? {}
        : {
            attachments: await reserveSavedAttachments(
              tx,
              id,
              parseMediaDeclarations(input.attachments),
            ),
          }),
      recordTypeId: resourceId,
      definitionVersion: active.revision,
      stageId,
    };
  },
};

function valueEnvelope(value: unknown): ScalarFieldValue | readonly string[] {
  if (Array.isArray(value)) {
    if (
      value.length > 32 ||
      !value.every(isPlatformId) ||
      new Set(value).size !== value.length
    )
      return rejectField();
    return value.slice().sort();
  }
  if (typeof value === "boolean") return value;
  if (typeof value === "string" && value.length <= 4096) return value;
  return fieldValue("money", value);
}
