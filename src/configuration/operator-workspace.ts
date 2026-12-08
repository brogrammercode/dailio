import { evaluateScopedBusinessOperation } from "../business/business-authority-resolver.js";
import type { BusinessTransaction } from "../platform/business-transaction.js";
import { allocatePlatformId } from "../platform/id-allocator.js";
import { isPlatformId } from "../platform/platform-id.js";
import {
  CommandFailure,
  objectInput,
  type CommandInput,
  type ProtectedCommand,
} from "../platform/protected-commands.js";
import { workflowTaskCommands } from "../workflow/tasks.js";
import { loadActiveType } from "./custom-records.js";
import { fieldValue, rejectField } from "./field-values.js";

const draftPermission = {
  permission: "custom.records.draft.save",
  resourceKind: "custom-record-type",
  requiresRecord: true,
  allowedCallers: ["operator"],
} as const;

export const saveRecordDraft: ProtectedCommand = {
  ...draftPermission,
  id: "custom-record.draft.save@1",
  async loadRecord(sql, businessId, id) {
    const type = await loadActiveType(sql, businessId, id);
    return (
      type && {
        businessId,
        resourceId: id,
        version: type.revision,
        status: "active",
      }
    );
  },
  authorizationFields(input) {
    return [
      ...Object.keys(input.values as CommandInput),
      ...(input.clearedFields as string[]),
    ];
  },
  parse(raw) {
    const input = objectInput(raw);
    const values = objectInput(input.values);
    const cleared =
      input.clearedFields === undefined ? [] : input.clearedFields;
    const { draftId, draftVersion } = input;
    if (
      Object.keys(input).some(
        (key) =>
          !["values", "clearedFields", "draftId", "draftVersion"].includes(key),
      ) ||
      (draftId === undefined
        ? draftVersion !== undefined
        : !isPlatformId(draftId) ||
          !Number.isSafeInteger(draftVersion) ||
          Number(draftVersion) < 1) ||
      !Array.isArray(cleared) ||
      (draftId === undefined && cleared.length > 0) ||
      Object.keys(values).length + cleared.length > 32 ||
      new Set(cleared).size !== cleared.length ||
      cleared.some((key) => !isPlatformId(key) || Object.hasOwn(values, key)) ||
      Object.keys(values).some((key) => !isPlatformId(key))
    )
      return rejectField();
    const parsed = Object.fromEntries(
      Object.entries(values).map(([key, value]) => {
        if (
          typeof value === "boolean" ||
          (typeof value === "string" &&
            value.length <= 4096 &&
            !value.includes("\0"))
        )
          return [key, value];
        return [key, fieldValue("money", value)];
      }),
    );
    return {
      values: parsed,
      clearedFields: cleared,
      ...(draftId === undefined
        ? {}
        : { draftId: String(draftId), draftVersion: Number(draftVersion) }),
    };
  },
  async execute(tx, { resourceId, expectedVersion, input }) {
    if (!resourceId || expectedVersion === undefined) return rejectField();
    const active = await saveGuard(tx, resourceId, expectedVersion);
    const definitions = await recordFields(tx, resourceId, expectedVersion);
    const cleared = input.clearedFields as string[];
    if (cleared.some((id) => !definitions.has(id))) return rejectField();
    const values = Object.fromEntries(
      Object.entries(input.values as CommandInput).map(([fieldId, value]) => {
        const field = definitions.get(fieldId);
        if (!field) return rejectField();
        return [fieldId, fieldValue(field.kind, value)];
      }),
    );
    const payload = JSON.stringify(values);
    if (input.draftId !== undefined) {
      const row = (
        await tx.query<{ id: string; version: number }>(
          `UPDATE op.operator_record_drafts SET draft_values=(draft_values - $8::text[]) || $7::jsonb,version=version+1,saved_at=clock_timestamp()
         WHERE business_id=$1 AND actor_id=$2 AND record_type_id=$3 AND definition_revision=$4 AND id=$5 AND version=$6
         RETURNING id,version`,
          [
            tx.businessId,
            tx.actorId,
            resourceId,
            expectedVersion,
            input.draftId,
            input.draftVersion,
            payload,
            cleared,
          ],
        )
      ).rows[0];
      if (!row) throw new CommandFailure(412, "DRAFT_CHANGED");
      return { id: row.id, version: row.version, status: "saved-draft" };
    }
    const id = await allocatePlatformId(tx);
    await tx.query(
      `INSERT INTO op.operator_record_drafts (id,business_id,actor_id,record_type_id,definition_revision,draft_values,module_id)
       VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7)`,
      [
        id,
        tx.businessId,
        tx.actorId,
        resourceId,
        expectedVersion,
        payload,
        active.module_id,
      ],
    );
    return { id, version: 1, status: "saved-draft" };
  },
};

async function saveGuard(
  tx: BusinessTransaction,
  typeId: string,
  revision: number,
) {
  const active = await loadActiveType(tx, tx.businessId, typeId);
  if (active?.revision !== revision)
    throw new CommandFailure(412, "VERSION_CONFLICT");
  return active;
}

async function recordFields(
  tx: BusinessTransaction,
  typeId: string,
  revision: number,
) {
  const rows = (
    await tx.query<{ id: string; label: string; kind: string }>(
      `SELECT field.id,field.kind,snapshot.fields->field.id->>'label' AS label FROM op.module_fields AS field
     JOIN op.module_revisions AS snapshot ON snapshot.business_id=field.business_id AND snapshot.module_id=field.module_id
     WHERE field.business_id=$1 AND field.record_type_id=$2 AND snapshot.revision=$3
       AND (snapshot.fields->field.id->>'archived')::boolean=false
       AND field.kind IN ('short-text','long-text','integer','decimal','money','date','time','boolean','url')
     ORDER BY field.id LIMIT 32`,
      [tx.businessId, typeId, revision],
    )
  ).rows;
  return new Map(rows.map((row) => [row.id, row]));
}

export async function readDraftForm(
  tx: BusinessTransaction,
  typeId: string,
  draftId?: string,
) {
  const active = await loadActiveType(tx, tx.businessId, typeId);
  if (!active) throw new CommandFailure(403, "FORBIDDEN");
  const subject = { resourceId: typeId };
  const actor = {
    userId: tx.actorId,
    caller: "operator" as const,
    active: true,
  };
  const load = async () => ({
    businessId: tx.businessId,
    resourceId: typeId,
    status: "active",
  });
  if (
    !(
      await evaluateScopedBusinessOperation(
        tx,
        actor,
        tx.businessId,
        draftPermission,
        subject,
        load,
      )
    ).allowed
  )
    throw new CommandFailure(403, "FORBIDDEN");

  const fields = [];
  for (const field of (
    await recordFields(tx, typeId, active.revision)
  ).values()) {
    if (
      (
        await evaluateScopedBusinessOperation(
          tx,
          actor,
          tx.businessId,
          draftPermission,
          { ...subject, field: field.id },
          load,
        )
      ).allowed
    )
      fields.push(field);
  }
  const saved =
    draftId &&
    (
      await tx.query<{
        id: string;
        version: number;
        definition_revision: number;
        draft_values: CommandInput;
      }>(
        `SELECT id,version,definition_revision,draft_values FROM op.operator_record_drafts
     WHERE business_id=$1 AND actor_id=$2 AND record_type_id=$3 AND id=$4`,
        [tx.businessId, tx.actorId, typeId, draftId],
      )
    ).rows[0];
  if (draftId && !saved) throw new CommandFailure(403, "FORBIDDEN");
  if (saved && saved.definition_revision !== active.revision)
    throw new CommandFailure(412, "DRAFT_SCHEMA_CHANGED");
  const values = Object.fromEntries(
    fields.flatMap(({ id }) => {
      const value = saved ? saved.draft_values[id] : undefined;
      return value === undefined ? [] : [[id, value]];
    }),
  );
  return {
    typeId,
    version: active.revision,
    fields,
    values,
    draft: saved ? { id: saved.id, version: saved.version } : null,
  };
}

type Projection<T> = { state: "ready"; items: T[] } | { state: "unavailable" };
async function project<T>(
  tx: BusinessTransaction,
  name: "inbox" | "drafts" | "types",
  read: () => Promise<T[]>,
): Promise<Projection<T>> {
  const point = "workspace_" + name;
  await tx.query("SAVEPOINT " + point);
  try {
    const items = await read();
    await tx.query("RELEASE SAVEPOINT " + point);
    return { state: "ready", items };
  } catch {
    await tx.query("ROLLBACK TO SAVEPOINT " + point);
    await tx.query("RELEASE SAVEPOINT " + point);
    return { state: "unavailable" };
  }
}

export async function readWorkspace(tx: BusinessTransaction) {
  const actor = {
    userId: tx.actorId,
    caller: "operator" as const,
    active: true,
  };
  const drafts = await project(tx, "drafts", async () => {
    const rows = (
      await tx.query<{
        id: string;
        typeId: string;
        label: string;
        savedAt: Date;
      }>(
        `SELECT draft.id,draft.record_type_id AS "typeId",type.label,draft.saved_at AS "savedAt"
       FROM op.operator_record_drafts AS draft JOIN op.custom_record_types AS type
         ON type.business_id=draft.business_id AND type.id=draft.record_type_id
       WHERE draft.business_id=$1 AND draft.actor_id=$2 ORDER BY draft.saved_at DESC,draft.id LIMIT 30`,
        [tx.businessId, tx.actorId],
      )
    ).rows;
    const visible = [];
    for (const row of rows) {
      const decision = await evaluateScopedBusinessOperation(
        tx,
        actor,
        tx.businessId,
        draftPermission,
        { resourceId: row.typeId },
        saveRecordDraft.loadRecord,
      );
      if (decision.allowed) visible.push(row);
    }
    return visible;
  });
  const types = await project(tx, "types", async () => {
    const rows = (
      await tx.query<{ id: string; label: string }>(
        `SELECT type.id,type.label FROM op.custom_record_types AS type JOIN op.module_activations AS active
         ON active.business_id=type.business_id AND active.module_id=type.module_id
       WHERE type.business_id=$1 AND active.disabled_at IS NULL ORDER BY type.id LIMIT 30`,
        [tx.businessId],
      )
    ).rows;
    const visible = [];
    for (const row of rows) {
      const decision = await evaluateScopedBusinessOperation(
        tx,
        actor,
        tx.businessId,
        draftPermission,
        { resourceId: row.id },
        async () => ({
          businessId: tx.businessId,
          resourceId: row.id,
          status: "active",
        }),
      );
      if (decision.allowed) visible.push(row);
    }
    return visible;
  });
  const inbox = await project(tx, "inbox", async () => {
    const rows = (
      await tx.query<{
        id: string;
        mode: string;
        status: string;
        version: number;
        holder: boolean;
        dueAt: Date;
      }>(
        `SELECT task.id,task.mode,task.status,task.version,task.claimant_id=$2 AS holder,task.deadline_at AS "dueAt"
       FROM op.workflow_tasks AS task JOIN op.workflow_task_eligible AS eligible
         ON eligible.business_id=task.business_id AND eligible.task_id=task.id AND eligible.user_id=$2
       WHERE task.business_id=$1 AND task.status IN ('open','claimed') AND task.deadline_at>clock_timestamp()
         AND (NOT task.exclude_initiator OR task.initiator_id<>$2)
         AND (task.claimant_id IS NULL OR task.claimant_id=$2)
         AND NOT EXISTS (SELECT 1 FROM op.workflow_task_votes WHERE business_id=$1 AND task_id=task.id AND voter_id=$2)
       ORDER BY task.deadline_at,task.id LIMIT 40`,
        [tx.businessId, tx.actorId],
      )
    ).rows;
    const visible = [];
    for (const row of rows) {
      const action =
        row.mode !== "work" ? "vote" : row.holder ? "complete" : "claim";
      const operation = workflowTaskCommands.find(
        (command) => command.id === "workflow.task." + action + "@1",
      )!;
      const decision = await evaluateScopedBusinessOperation(
        tx,
        actor,
        tx.businessId,
        operation,
        { resourceId: row.id },
        operation.loadRecord,
      );
      if (decision.allowed)
        visible.push({
          id: row.id,
          status: row.status,
          dueAt: row.dueAt,
          action,
          commandId: operation.id,
          expectedVersion: row.version,
          inputSchema:
            action === "vote"
              ? { decision: ["approve", "reject"] as const }
              : {},
        });
    }
    return visible;
  });
  return { drafts, types, inbox };
}
