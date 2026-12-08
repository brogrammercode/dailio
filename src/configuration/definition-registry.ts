import type { BusinessTransaction } from "../platform/business-transaction.js";
import { CommandFailure } from "../platform/protected-commands.js";
import type { ReadOnlyQueries } from "../business/business-authority-resolver.js";

export async function loadModule(
  sql: ReadOnlyQueries,
  businessId: string,
  moduleId: string,
) {
  const row = (
    await sql.query<{ revision: number; created_by: string }>(
      `SELECT revision, created_by FROM op.module_revisions
       WHERE business_id=$1 AND module_id=$2 ORDER BY revision DESC LIMIT 1`,
      [businessId, moduleId],
    )
  ).rows[0];
  return (
    row && {
      businessId,
      resourceId: moduleId,
      version: row.revision,
      ownerUserId: row.created_by,
    }
  );
}

export async function reviseField(
  tx: BusinessTransaction,
  change: {
    moduleId: string;
    version: number;
    fieldId: string;
    label?: string;
    effectId: string;
  },
) {
  const { moduleId, version, fieldId, label, effectId } = change;
  const field = (
    await tx.query<{ archived: boolean }>(
      `SELECT (revision.fields -> $4::text ->> 'archived')::boolean AS archived
       FROM op.module_revisions AS revision
       JOIN op.module_fields AS field ON field.business_id=revision.business_id AND field.module_id=revision.module_id AND field.id=$4
       WHERE revision.business_id=$1 AND revision.module_id=$2 AND revision.revision=$3
         AND revision.fields ? $4::text`,
      [tx.businessId, moduleId, version, fieldId],
    )
  ).rows[0];
  if (!field) throw new CommandFailure(403, "FORBIDDEN");
  if (field.archived) throw new CommandFailure(409, "FIELD_ARCHIVED");

  // An entire revision is one insert so fields cannot be attached to an older publication.
  const path = [fieldId, label === undefined ? "archived" : "label"];
  const next = version + 1;
  await tx.query(
    `INSERT INTO op.module_revisions (business_id,module_id,revision,label,created_by,changed_by,effect_id,change_kind,target_field_id,fields,stages)
     SELECT business_id,module_id,$4,label,created_by,$5,$6,$7,$8,jsonb_set(fields,$9::text[],$10::jsonb,false),stages
     FROM op.module_revisions WHERE business_id=$1 AND module_id=$2 AND revision=$3`,
    [
      tx.businessId,
      moduleId,
      version,
      next,
      tx.actorId,
      effectId,
      label === undefined ? "field_archived" : "field_renamed",
      fieldId,
      path,
      JSON.stringify(label ?? true),
    ],
  );
  return { id: moduleId, version: next, fieldId };
}

// Historical rendering resolves a pinned publication, never the editable draft.
export async function readPublishedFields(
  tx: BusinessTransaction,
  moduleId: string,
  revision: number,
) {
  return (
    await tx.query<{
      field_id: string;
      label: string;
      kind: string;
      archived: boolean;
    }>(
      `SELECT identity.id AS field_id, field.value->>'label' AS label,identity.kind,
              (field.value->>'archived')::boolean AS archived
       FROM op.module_publications AS publication
       JOIN op.module_revisions AS snapshot USING (business_id,module_id,revision)
       CROSS JOIN LATERAL jsonb_each(snapshot.fields) AS field
       JOIN op.module_fields AS identity
         ON identity.business_id=snapshot.business_id AND identity.module_id=snapshot.module_id AND identity.id=field.key
       WHERE publication.business_id=$1 AND publication.module_id=$2 AND publication.revision=$3
       ORDER BY identity.id`,
      [tx.businessId, moduleId, revision],
    )
  ).rows;
}
