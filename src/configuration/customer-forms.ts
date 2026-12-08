import { auditDirectory } from "../business/directory-audit.js";
import {
  DirectoryAlreadyProcessed,
  DirectoryConflict,
  directoryDigest,
  recordBusinessCommand,
} from "../business/directory-command.js";
import type { BusinessTransaction } from "../platform/business-transaction.js";
import { isPlatformId } from "../platform/platform-id.js";
import {
  CommandFailure,
  objectInput,
  type ProtectedCommand,
} from "../platform/protected-commands.js";
import { lockPublicationScopes } from "../platform/publication-locks.js";
import { createCustomRecord, loadActiveType } from "./custom-records.js";
import { loadModule } from "./definition-registry.js";
import { simpleFieldKinds } from "./field-values.js";
import { moduleReadiness } from "./module-readiness.js";

const actionId = "customer.form.submit@1";
type FormField = {
  id: string;
  label: string;
  kind: string;
  required: boolean;
  defaulted: boolean;
};

async function fieldsForForm(
  tx: BusinessTransaction,
  moduleId: string,
  typeId: string,
  version: number,
  stage: string | null,
) {
  return (
    await tx.query<FormField>(
      `SELECT field.id,field.kind,revision.fields->field.id->>'label' AS label,
       coalesce((revision.fields->field.id->>'required')::boolean,false)
         OR coalesce((revision.fields->field.id->'requiredIn') ? $5,false) AS required,
       revision.fields->field.id ? 'defaultValue' AS defaulted
     FROM op.module_fields AS field JOIN op.module_revisions AS revision USING (business_id,module_id)
     WHERE field.business_id=$1 AND field.module_id=$2 AND field.record_type_id=$3 AND revision.revision=$4
       AND (revision.fields->field.id->>'archived')::boolean=false ORDER BY field.id LIMIT 33`,
      [tx.businessId, moduleId, typeId, version, stage],
    )
  ).rows;
}

export const releaseCustomerForm: ProtectedCommand = {
  id: "configuration.customer-form.release@1",
  permission: "configuration.publish",
  resourceKind: "module",
  requiresRecord: true,
  loadRecord: loadModule,
  allowedCallers: ["operator", "representative"],
  representativeScope: "configuration.publish",
  authorizationFields(input) {
    return input.fieldIds as string[];
  },
  parse(raw) {
    const value = objectInput(raw);
    if (
      Object.keys(value).length !== 3 ||
      !isPlatformId(value.purposeId) ||
      !isPlatformId(value.typeId) ||
      !Array.isArray(value.fieldIds) ||
      value.fieldIds.length < 1 ||
      value.fieldIds.length > 32 ||
      !value.fieldIds.every(isPlatformId) ||
      new Set(value.fieldIds).size !== value.fieldIds.length
    )
      throw new CommandFailure(422, "VALIDATION_FAILED");
    return {
      purposeId: value.purposeId,
      typeId: value.typeId,
      fieldIds: value.fieldIds.slice().sort(),
    };
  },
  async lockScope(tx, moduleId) {
    if (moduleId)
      await lockPublicationScopes(tx, tx.businessId, "module", [moduleId]);
  },
  async execute(tx, { resourceId, expectedVersion, input, effectId }) {
    if (!resourceId || !expectedVersion)
      throw new CommandFailure(422, "VALIDATION_FAILED");
    const active = await loadActiveType(
      tx,
      tx.businessId,
      String(input.typeId),
    );
    if (
      !active ||
      active.module_id !== resourceId ||
      active.revision !== expectedVersion
    )
      throw new CommandFailure(412, "VERSION_CONFLICT");
    const purpose = await tx.query(
      "SELECT 1 FROM op.module_qr_purposes WHERE business_id=$1 AND module_id=$2 AND id=$3 AND purpose='custom-form'",
      [tx.businessId, resourceId, input.purposeId],
    );
    if (purpose.rowCount !== 1) throw new CommandFailure(403, "FORBIDDEN");
    const fields = await fieldsForForm(
      tx,
      resourceId,
      String(input.typeId),
      expectedVersion,
      active.stages[0]?.id ?? null,
    );
    const selected = new Set(input.fieldIds as string[]);
    const writable = fields.filter(
      ({ id, kind }) =>
        selected.has(id) && simpleFieldKinds.some((value) => value === kind),
    );
    if (
      fields.length > 32 ||
      writable.length !== selected.size ||
      fields.some(
        ({ id, required, defaulted }) =>
          required && !defaulted && !selected.has(id),
      )
    )
      throw new CommandFailure(422, "CUSTOMER_FORM_FIELDS_INVALID");
    const result = await tx.query(
      `INSERT INTO op.customer_form_releases(business_id,purpose_id,module_id,record_type_id,revision,field_ids,released_by,effect_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT DO NOTHING`,
      [
        tx.businessId,
        input.purposeId,
        resourceId,
        input.typeId,
        expectedVersion,
        input.fieldIds,
        tx.actorId,
        effectId,
      ],
    );
    if (!result.rowCount)
      throw new CommandFailure(409, "CUSTOMER_FORM_ALREADY_RELEASED");
    await auditDirectory(tx, "customer_form_released", String(input.purposeId));
    return { id: input.purposeId, configurationVersion: expectedVersion };
  },
};

async function readOffer(tx: BusinessTransaction, purposeId: string) {
  const release = (
    await tx.query<{
      module_id: string;
      record_type_id: string;
      revision: number;
      field_ids: string[];
    }>(
      `SELECT release.module_id,release.record_type_id,release.revision,release.field_ids
     FROM op.customer_form_releases AS release JOIN op.module_activations AS active USING (business_id,module_id,revision)
     WHERE release.business_id=$1 AND release.purpose_id=$2 AND active.disabled_at IS NULL`,
      [tx.businessId, purposeId],
    )
  ).rows[0];
  if (!release) return;
  const active = await loadActiveType(
    tx,
    tx.businessId,
    release.record_type_id,
  );
  if (!active || active.revision !== release.revision) return;
  const fields = (
    await fieldsForForm(
      tx,
      release.module_id,
      release.record_type_id,
      release.revision,
      active.stages[0]?.id ?? null,
    )
  )
    .filter((field) => release.field_ids.includes(field.id))
    .map(({ id, label, kind, required, defaulted }) => ({
      id,
      label,
      kind,
      required: required && !defaulted,
    }));
  const readiness = await moduleReadiness(
    tx,
    tx.businessId,
    release.module_id,
    release.revision,
  );
  const blocked =
    fields.length !== release.field_ids.length ||
    !Object.values(readiness).every(Boolean);
  return {
    release,
    offer: {
      id: actionId,
      configurationVersion: release.revision,
      expectedVersion: release.revision,
      fields,
      ...(blocked ? { blockedReason: "FORM_UNAVAILABLE" } : {}),
    },
  };
}

export async function customerFormOffer(
  tx: BusinessTransaction,
  purposeId: string,
) {
  return (await readOffer(tx, purposeId))?.offer;
}

export async function submitCustomerForm(
  tx: BusinessTransaction,
  purpose: { id: string; moduleId: string },
  personId: string,
  key: unknown,
  raw: unknown,
) {
  if (typeof key !== "string" || !/^[A-Za-z0-9_-]{16,128}$/.test(key))
    throw new CommandFailure(400, "INVALID_REQUEST");
  const body = objectInput(raw);
  if (
    Object.keys(body).length !== 4 ||
    body.actionId !== actionId ||
    !Number.isSafeInteger(body.expectedVersion) ||
    body.configurationVersion !== body.expectedVersion
  )
    throw new CommandFailure(422, "VALIDATION_FAILED");
  const input = createCustomRecord.parse({ values: body.values });
  const keys = Object.keys(input.values as object).sort();
  await lockPublicationScopes(tx, tx.businessId, "module", [purpose.moduleId]);
  const live = await readOffer(tx, purpose.id);
  if (
    !live ||
    live.release.module_id !== purpose.moduleId ||
    live.offer.expectedVersion !== body.expectedVersion
  )
    throw new CommandFailure(412, "VERSION_CONFLICT");
  if (live.offer.blockedReason)
    throw new CommandFailure(409, "FORM_UNAVAILABLE");
  if (keys.some((id) => !live.offer.fields.some((field) => field.id === id)))
    throw new CommandFailure(403, "FORBIDDEN");
  const values = input.values as Record<string, unknown>;
  const digest = directoryDigest(
    JSON.stringify([
      purpose.id,
      personId,
      body.expectedVersion,
      keys.map((id) => [id, values[id]]),
    ]),
  );
  try {
    return await recordBusinessCommand(
      tx,
      actionId,
      directoryDigest(key),
      digest,
      async (effectId) => {
        const result = await createCustomRecord.execute(tx, {
          effectId,
          input,
          resourceId: live.release.record_type_id,
          expectedVersion: live.release.revision,
          actingUserId: tx.actorId,
        });
        if (!("id" in result) || !isPlatformId(result.id))
          throw new Error("Missing form receipt");
        await auditDirectory(tx, "customer_form_submitted", result.id);
        return { id: result.id, status: "confirmed" };
      },
    );
  } catch (error) {
    if (error instanceof DirectoryConflict)
      throw new CommandFailure(409, "IDEMPOTENCY_CONFLICT");
    if (error instanceof DirectoryAlreadyProcessed)
      throw new CommandFailure(409, "ALREADY_PROCESSED");
    throw error;
  }
}
