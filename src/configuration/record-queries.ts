import { createHmac, timingSafeEqual } from "node:crypto";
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
import { loadActiveType } from "./custom-records.js";
import { configurationLabel } from "./definition-commands.js";
import {
  fieldValue,
  rejectField,
  type ScalarFieldValue,
} from "./field-values.js";
import { readFieldDefinitions } from "./record-calculation.js";
import { loadRecord, principal, recordRead } from "./record-relationships.js";

type Filter = {
  fieldId: string;
  operator: "equals" | "contains";
  value: ScalarFieldValue;
};
type RecordQuery = {
  columns: readonly string[];
  filters: readonly Filter[];
  search?: { fields: readonly string[]; text: string };
  sort: "newest" | "oldest";
};
type ListRow = {
  id: string;
  created_at: string;
  values: Record<string, ScalarFieldValue>;
};
type ListItem = { id: string; values: Record<string, ScalarFieldValue> };

const listPermission = {
  permission: "custom.records.list",
  resourceKind: "custom-record-type",
  requiresRecord: true,
  allowedCallers: ["operator"],
} as const;

async function loadListType(
  sql: ReadOnlyQueries,
  businessId: string,
  id: string,
) {
  const active = await loadActiveType(sql, businessId, id);
  return (
    active && {
      businessId,
      resourceId: id,
      version: active.revision,
      status: "active",
    }
  );
}

function listIds(raw: unknown, max: number): readonly string[] {
  if (
    !Array.isArray(raw) ||
    raw.length > max ||
    !raw.every(isPlatformId) ||
    new Set(raw).size !== raw.length
  )
    return rejectField();
  return raw;
}

function parseQuery(raw: unknown): RecordQuery {
  const input = objectInput(raw);
  const { columns = [], filters = [], sort = "newest" } = input;
  if (
    Object.keys(input).some(
      (key) => !["columns", "filters", "search", "sort"].includes(key),
    ) ||
    !Array.isArray(filters) ||
    filters.length > 8 ||
    (sort !== "newest" && sort !== "oldest")
  )
    return rejectField();
  const selection = listIds(columns, 16);
  const conditions = filters.map((value: unknown): Filter => {
    const filter = objectInput(value);
    if (
      Object.keys(filter).length !== 3 ||
      !isPlatformId(filter.fieldId) ||
      (filter.operator !== "equals" && filter.operator !== "contains")
    )
      return rejectField();
    const candidate = filter.value;
    const scalar =
      typeof candidate === "string" || typeof candidate === "boolean"
        ? candidate
        : fieldValue("money", candidate);
    if (typeof scalar === "string" && scalar.length > 4096)
      return rejectField();
    return {
      fieldId: filter.fieldId,
      operator: filter.operator,
      value: scalar,
    };
  });
  if (input.search === undefined)
    return { columns: selection, filters: conditions, sort };
  const search = objectInput(input.search);
  if (Object.keys(search).length !== 2 || typeof search.text !== "string")
    return rejectField();
  const text = search.text.trim().toLowerCase();
  const fields = listIds(search.fields, 8);
  if (
    !fields.length ||
    !text ||
    text.length > 120 ||
    /[\u0000-\u001f\u007f]/u.test(text)
  )
    return rejectField();
  return {
    columns: selection,
    filters: conditions,
    sort,
    search: { fields, text },
  };
}

function isSearchable(kind: string) {
  return kind === "short-text" || kind === "long-text" || kind === "url";
}

async function checkQuery(
  tx: BusinessTransaction,
  typeId: string,
  query: RecordQuery,
  expectedRevision?: number,
) {
  const actor = principal(tx);
  const permitted = (field?: string) =>
    evaluateScopedBusinessOperation(
      tx,
      actor,
      tx.businessId,
      listPermission,
      { resourceId: typeId, ...(field === undefined ? {} : { field }) },
      loadListType,
    );
  if (!(await permitted()).allowed) throw new CommandFailure(403, "FORBIDDEN");
  const type = await loadActiveType(tx, tx.businessId, typeId);
  if (
    !type ||
    (expectedRevision !== undefined && type.revision !== expectedRevision)
  )
    throw new CommandFailure(412, "VERSION_CONFLICT");

  const kinds = await readFieldDefinitions(
    tx,
    type.module_id,
    typeId,
    type.revision,
  );
  const requested = new Set([
    ...query.columns,
    ...query.filters.map(({ fieldId }) => fieldId),
    ...(query.search?.fields ?? []),
  ]);
  for (const id of requested) {
    if (!(await permitted(id)).allowed)
      throw new CommandFailure(403, "FORBIDDEN");
    const field = kinds.get(id);
    if (!field || field.kind === "relationship" || field.kind === "calculated")
      return rejectField();
  }
  const normalized = query.filters.map((filter) => {
    const kind = kinds.get(filter.fieldId)!.kind;
    if (filter.operator === "contains") {
      if (!isSearchable(kind) || typeof filter.value !== "string")
        return rejectField();
      const value = filter.value.trim().toLowerCase();
      if (!value || value.length > 120 || /[\u0000-\u001f\u007f]/u.test(value))
        return rejectField();
      return { ...filter, value };
    }
    return { ...filter, value: fieldValue(kind, filter.value) };
  });
  if (query.search?.fields.some((id) => !isSearchable(kinds.get(id)!.kind)))
    return rejectField();
  return {
    query: { ...query, filters: normalized },
    revision: type.revision,
    moduleId: type.module_id,
  };
}

export const saveRecordView: ProtectedCommand = {
  id: "custom-record.view.save@1",
  permission: "custom.views.save",
  resourceKind: listPermission.resourceKind,
  requiresRecord: true,
  allowedCallers: ["operator"],
  loadRecord: loadListType,
  authorizationFields(input) {
    const query = input.query as unknown as RecordQuery;
    return [
      ...new Set([
        ...query.columns,
        ...query.filters.map(({ fieldId }) => fieldId),
        ...(query.search?.fields ?? []),
      ]),
    ];
  },
  parse(raw) {
    const input = objectInput(raw);
    if (Object.keys(input).length !== 2) return rejectField();
    return {
      label: configurationLabel(input.label),
      query: parseQuery(input.query),
    };
  },
  async execute(tx, { resourceId, expectedVersion, input, effectId }) {
    if (!resourceId || expectedVersion === undefined) return rejectField();
    const { query, revision, moduleId } = await checkQuery(
      tx,
      resourceId,
      input.query as unknown as RecordQuery,
      expectedVersion,
    );
    const id = await allocatePlatformId(tx);
    const inserted = await tx.query(
      `INSERT INTO op.custom_record_views (id,business_id,record_type_id,actor_id,definition_revision,label,criteria,effect_id,module_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9) ON CONFLICT DO NOTHING`,
      [
        id,
        tx.businessId,
        resourceId,
        tx.actorId,
        revision,
        input.label,
        JSON.stringify(query),
        effectId,
        moduleId,
      ],
    );
    if (!inserted.rowCount) throw new CommandFailure(409, "VIEW_NAME_CONFLICT");
    return { id, recordTypeId: resourceId, definitionVersion: revision };
  },
};

type Position = { createdAt: string; id: string };
function seal(key: Buffer, scope: string, position: Position) {
  const opaque = Buffer.from(JSON.stringify(position)).toString("base64url");
  return (
    opaque +
    "." +
    createHmac("sha256", key)
      .update(scope)
      .update(".")
      .update(opaque)
      .digest("base64url")
  );
}

function unseal(
  key: Buffer,
  scope: string,
  raw: unknown,
): Position | undefined {
  if (raw === undefined) return undefined;
  if (
    typeof raw !== "string" ||
    raw.length > 384 ||
    !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/u.test(raw)
  )
    return rejectField();
  const [opaque, hash] = raw.split(".") as [string, string];
  const stamp = createHmac("sha256", key)
    .update(scope)
    .update(".")
    .update(opaque)
    .digest();
  if (!timingSafeEqual(stamp, Buffer.from(hash, "base64url")))
    return rejectField();
  const decoded = JSON.parse(
    Buffer.from(opaque, "base64url").toString("utf8"),
  ) as Position;
  return decoded;
}

export async function queryRecords(
  tx: BusinessTransaction,
  typeId: string,
  body: unknown,
  cursorKey: Buffer,
) {
  const input = objectInput(body);
  const { viewId, query: rawQuery, cursor, limit = 25 } = input;
  if (
    Object.keys(input).some(
      (key) => !["viewId", "query", "cursor", "limit"].includes(key),
    ) ||
    typeof limit !== "number" ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 50 ||
    (viewId !== undefined && (!isPlatformId(viewId) || rawQuery !== undefined))
  )
    return rejectField();
  const view =
    viewId === undefined
      ? undefined
      : (
          await tx.query<{
            criteria: RecordQuery;
            definition_revision: number;
          }>(
            "SELECT criteria,definition_revision FROM op.custom_record_views WHERE business_id=$1 AND record_type_id=$2 AND actor_id=$3 AND id=$4",
            [tx.businessId, typeId, tx.actorId, viewId],
          )
        ).rows[0];
  if (viewId !== undefined && !view) throw new CommandFailure(403, "FORBIDDEN");
  const { query, revision } = await checkQuery(
    tx,
    typeId,
    view?.criteria ?? parseQuery(rawQuery ?? {}),
    view?.definition_revision,
  );
  const scope = JSON.stringify([
    tx.businessId,
    tx.actorId,
    typeId,
    revision,
    query,
  ]);
  let position = unseal(cursorKey, scope, cursor);
  const matching: { row: ListRow; item: ListItem }[] = [];
  const ascending = query.sort === "oldest";
  const compare = ascending ? ">" : "<";
  const order = ascending ? "ASC" : "DESC";
  while (matching.length <= limit) {
    const page = await tx.query<ListRow>(
      `SELECT id,created_at::text,values FROM op.custom_records
       WHERE business_id=$1 AND record_type_id=$2
         AND ($3::timestamptz IS NULL OR (created_at,id) ${compare} ($3::timestamptz,$4))
       ORDER BY created_at ${order},id ${order} LIMIT 40`,
      [
        tx.businessId,
        typeId,
        position?.createdAt ?? null,
        position?.id ?? null,
      ],
    );
    for (const row of page.rows) {
      position = { createdAt: row.created_at, id: row.id };
      const item = await projectRecord(tx, row, query);
      if (item) matching.push({ row, item });
      if (matching.length > limit) break;
    }
    if (page.rows.length < 40) break;
  }
  const last = matching[limit - 1]?.row;
  const next =
    matching.length > limit && last
      ? seal(cursorKey, scope, { createdAt: last.created_at, id: last.id })
      : null;
  return {
    items: matching.slice(0, limit).map(({ item }) => item),
    next,
    definitionVersion: revision,
  };
}

async function projectRecord(
  tx: BusinessTransaction,
  row: ListRow,
  query: RecordQuery,
) {
  const actor = principal(tx);
  const allowed = async (field?: string) =>
    (
      await evaluateScopedBusinessOperation(
        tx,
        actor,
        tx.businessId,
        recordRead,
        { resourceId: row.id, ...(field === undefined ? {} : { field }) },
        loadRecord,
      )
    ).allowed;
  if (!(await allowed())) return undefined;
  const permitted = new Set<string>();
  for (const id of new Set([
    ...query.columns,
    ...query.filters.map(({ fieldId }) => fieldId),
    ...(query.search?.fields ?? []),
  ])) {
    if (await allowed(id)) permitted.add(id);
  }
  for (const filter of query.filters) {
    if (!permitted.has(filter.fieldId)) return undefined;
    const value = row.values[filter.fieldId];
    if (filter.operator === "contains") {
      if (
        typeof value !== "string" ||
        !value.toLowerCase().includes(String(filter.value))
      )
        return undefined;
    } else if (!equalValue(value, filter.value)) return undefined;
  }
  if (
    query.search &&
    !query.search.fields.some(
      (id) =>
        permitted.has(id) &&
        typeof row.values[id] === "string" &&
        String(row.values[id]).toLowerCase().includes(query.search!.text),
    )
  )
    return undefined;
  return {
    id: row.id,
    values: Object.fromEntries(
      query.columns.flatMap((id) =>
        permitted.has(id) && row.values[id] !== undefined
          ? [[id, row.values[id]]]
          : [],
      ),
    ),
  };
}

function equalValue(
  first: ScalarFieldValue | undefined,
  second: ScalarFieldValue,
) {
  if (first === second) return true;
  return (
    typeof first === "object" &&
    typeof second === "object" &&
    first.currency === second.currency &&
    first.minorUnits === second.minorUnits
  );
}
