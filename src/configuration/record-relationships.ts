import {
  evaluateScopedBusinessOperation,
  type ReadOnlyQueries,
} from "../business/business-authority-resolver.js";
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
import { rejectField } from "./field-values.js";

const cardinalities = ["one-to-one", "one-to-many", "many-to-many"] as const;
type Cardinality = (typeof cardinalities)[number];

export const recordRead = {
  permission: "custom.records.read",
  resourceKind: "custom-record",
  requiresRecord: true,
  allowedCallers: ["operator"],
} as const;

const typeRead = {
  ...recordRead,
  permission: "configuration.types.read",
  resourceKind: "custom-record-type",
} as const;

export interface Relationship {
  readonly fieldId: string;
  readonly targetTypeId: string;
  readonly cardinality: Cardinality;
}

export const addRelationship: ProtectedCommand = {
  id: "configuration.relationship.add@1",
  permission: "configuration.relationships.create",
  resourceKind: configurationResourceKind,
  requiresRecord: true,
  allowedCallers: ["operator"],
  loadRecord: loadModule,
  parse(raw) {
    const input = objectInput(raw);
    const { sourceTypeId, targetTypeId, cardinality, required = false } = input;
    if (
      Object.keys(input).some(
        (key) =>
          ![
            "sourceTypeId",
            "targetTypeId",
            "label",
            "cardinality",
            "required",
          ].includes(key),
      ) ||
      !isPlatformId(sourceTypeId) ||
      !isPlatformId(targetTypeId) ||
      !cardinalities.some((kind) => kind === cardinality) ||
      typeof required !== "boolean"
    )
      return rejectField();
    return {
      sourceTypeId,
      targetTypeId,
      label: configurationLabel(input.label),
      cardinality: String(cardinality),
      required,
    };
  },
  async execute(tx, { resourceId, expectedVersion, input, effectId }) {
    const sourceTypeId = String(input.sourceTypeId);
    const targetTypeId = String(input.targetTypeId);
    const authorize = await evaluateScopedBusinessOperation(
      tx,
      principal(tx),
      tx.businessId,
      typeRead,
      { resourceId: targetTypeId },
      async (sql, businessId, id) => {
        const target = await sql.query(
          "SELECT id FROM op.custom_record_types WHERE business_id=$1 AND id=$2",
          [businessId, id],
        );
        return target.rowCount === 1
          ? { businessId, resourceId: id }
          : undefined;
      },
    );
    if (!authorize.allowed) throw new CommandFailure(403, "FORBIDDEN");
    const source = await tx.query(
      "SELECT id FROM op.custom_record_types WHERE business_id=$1 AND module_id=$2 AND id=$3",
      [tx.businessId, resourceId, sourceTypeId],
    );
    if (source.rowCount !== 1 || expectedVersion === undefined)
      throw new CommandFailure(403, "FORBIDDEN");

    const fieldId = await allocatePlatformId(tx);
    await tx.query(
      "INSERT INTO op.module_fields (id,business_id,module_id,record_type_id,kind) VALUES ($1,$2,$3,$4,'relationship')",
      [fieldId, tx.businessId, resourceId, sourceTypeId],
    );
    await tx.query(
      `INSERT INTO op.module_relationships (field_id,business_id,module_id,source_type_id,target_type_id,cardinality)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [
        fieldId,
        tx.businessId,
        resourceId,
        sourceTypeId,
        targetTypeId,
        input.cardinality,
      ],
    );
    const next = expectedVersion + 1;
    await tx.query(
      `INSERT INTO op.module_revisions (business_id,module_id,revision,label,created_by,changed_by,effect_id,change_kind,target_field_id,fields,stages)
       SELECT business_id,module_id,$4,label,created_by,$5,$6,'field_added',$7,jsonb_set(fields,ARRAY[$7::text],$8::jsonb,true),stages
       FROM op.module_revisions WHERE business_id=$1 AND module_id=$2 AND revision=$3`,
      [
        tx.businessId,
        resourceId,
        expectedVersion,
        next,
        tx.actorId,
        effectId,
        fieldId,
        JSON.stringify({
          label: input.label,
          archived: false,
          required: input.required,
          requiredIn: [],
          unique: false,
        }),
      ],
    );
    return { id: resourceId, version: next, fieldId };
  },
};

export async function verifyRelationshipTargets(
  tx: BusinessTransaction,
  link: Relationship,
  supplied: unknown,
): Promise<readonly string[]> {
  if (
    !Array.isArray(supplied) ||
    supplied.length > (link.cardinality === "one-to-one" ? 1 : 32) ||
    !supplied.every(isPlatformId) ||
    new Set(supplied).size !== supplied.length
  )
    return rejectField();
  for (const targetId of supplied) {
    const decision = await evaluateScopedBusinessOperation(
      tx,
      principal(tx),
      tx.businessId,
      recordRead,
      { resourceId: targetId },
      (sql, businessId, id) =>
        loadRecord(sql, businessId, id, link.targetTypeId),
    );
    if (!decision.allowed) throw new CommandFailure(403, "FORBIDDEN");
  }
  return supplied;
}

export async function storeRelationshipLinks(
  tx: BusinessTransaction,
  source: {
    moduleId: string;
    typeId: string;
    recordId: string;
    revision: number;
  },
  link: Relationship,
  targetIds: readonly string[],
): Promise<void> {
  for (const targetId of targetIds) {
    const inserted = await tx.query(
      `INSERT INTO op.custom_record_links (id,business_id,module_id,source_type_id,source_record_id,source_revision,field_id,target_type_id,target_record_id,cardinality)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT DO NOTHING`,
      [
        await allocatePlatformId(tx),
        tx.businessId,
        source.moduleId,
        source.typeId,
        source.recordId,
        source.revision,
        link.fieldId,
        link.targetTypeId,
        targetId,
        link.cardinality,
      ],
    );
    if (inserted.rowCount !== 1)
      throw new CommandFailure(409, "RELATIONSHIP_CONFLICT");
  }
}

export async function loadRecord(
  sql: ReadOnlyQueries,
  businessId: string,
  id: string,
  typeId?: string,
) {
  const row = (
    await sql.query<{ created_by: string }>(
      "SELECT created_by FROM op.custom_records WHERE business_id=$1 AND id=$2 AND ($3::text IS NULL OR record_type_id=$3)",
      [businessId, id, typeId ?? null],
    )
  ).rows[0];
  return row && { businessId, resourceId: id, ownerUserId: row.created_by };
}

export function principal(tx: BusinessTransaction) {
  return { userId: tx.actorId, caller: tx.caller, active: true };
}

export async function readIncomingLinks(
  tx: BusinessTransaction,
  recordId: string,
  after: string | undefined,
) {
  const actor = principal(tx);
  const target = await evaluateScopedBusinessOperation(
    tx,
    actor,
    tx.businessId,
    recordRead,
    { resourceId: recordId },
    loadRecord,
  );
  if (!target.allowed) throw new CommandFailure(403, "FORBIDDEN");

  const found: { id: string; fieldId: string; sourceRecordId: string }[] = [];
  let cursor = after;
  while (found.length < 26) {
    const page = await tx.query<{
      id: string;
      field_id: string;
      source_record_id: string;
    }>(
      `SELECT id,field_id,source_record_id FROM op.custom_record_links
       WHERE business_id=$1 AND target_record_id=$2 AND ($3::text IS NULL OR id > $3)
       ORDER BY id LIMIT 25`,
      [tx.businessId, recordId, cursor ?? null],
    );
    for (const row of page.rows) {
      cursor = row.id;
      const source = await evaluateScopedBusinessOperation(
        tx,
        actor,
        tx.businessId,
        recordRead,
        { resourceId: row.source_record_id, field: row.field_id },
        loadRecord,
      );
      if (source.allowed)
        found.push({
          id: row.id,
          fieldId: row.field_id,
          sourceRecordId: row.source_record_id,
        });
      if (found.length === 26) break;
    }
    if (page.rows.length < 25) break;
  }
  const items = found.slice(0, 25);
  return { items, next: found.length === 26 ? items.at(-1)!.id : null };
}
