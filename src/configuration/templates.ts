import type { BusinessTransaction } from "../platform/business-transaction.js";
import { allocatePlatformId } from "../platform/id-allocator.js";
import { isPlatformId } from "../platform/platform-id.js";
import {
  CommandFailure,
  objectInput,
  type ProtectedCommand,
} from "../platform/protected-commands.js";
import { blankModuleCommand, createModuleDraft } from "./blank-module.js";
import { configurationLabel } from "./definition-commands.js";
import { rejectField } from "./field-values.js";

const access = {
  permission: "configuration.templates.apply",
  resourceKind: "template",
  requiresRecord: false,
  allowedCallers: ["operator"],
} as const;

function list(value: unknown, max: number): readonly unknown[] {
  if (!Array.isArray(value) || value.length > max) return rejectField();
  return value;
}

const permissions = new Map([
  ["custom.records.create", "custom-record-type"],
  ["custom.records.list", "custom-record-type"],
  ["custom.records.read", "custom-record"],
]);

// The platform catalogue contains portable definitions. It never accepts a Business export.
export function parseTemplate(raw: unknown) {
  const source = objectInput(raw);
  if (
    Object.keys(source).some(
      (key) => !["modules", "teams", "roles", "qrPurposes"].includes(key),
    )
  )
    return rejectField();
  const modules = list(source.modules, 8).map((module) =>
    blankModuleCommand.parse(module),
  );
  if (!modules.length) return rejectField();
  const teams = list(source.teams ?? [], 16).map(configurationLabel);
  const roles = list(source.roles ?? [], 16).map((value) => {
    const role = objectInput(value);
    if (Object.keys(role).length !== 2) return rejectField();
    const name = configurationLabel(role.name);
    if (name.toUpperCase() === "OWNER") return rejectField();
    const allowed = list(role.permissions, permissions.size);
    if (new Set(allowed).size !== allowed.length) return rejectField();
    const grants = allowed.map((permission) => {
      if (typeof permission !== "string") return rejectField();
      const resourceKind = permissions.get(permission);
      if (!resourceKind) return rejectField();
      return { permission, resourceKind };
    });
    return { name, grants };
  });
  const qrPurposes = list(source.qrPurposes ?? [], 16).map((value) => {
    const purpose = objectInput(value);
    if (
      Object.keys(purpose).length !== 3 ||
      purpose.kind !== "custom-form" ||
      typeof purpose.module !== "number" ||
      !Number.isInteger(purpose.module) ||
      purpose.module < 0 ||
      purpose.module >= modules.length
    )
      return rejectField();
    return {
      label: configurationLabel(purpose.label),
      kind: purpose.kind,
      module: purpose.module,
    };
  });
  return { modules, teams, roles, qrPurposes };
}

async function readTemplate(tx: BusinessTransaction, templateId: unknown) {
  const row = (
    await tx.query<{ label: string; blueprint: unknown }>(
      "SELECT label,blueprint FROM op.template_versions WHERE id=$1",
      [templateId],
    )
  ).rows[0];
  if (!row) throw new CommandFailure(403, "FORBIDDEN");
  return { label: row.label, ...parseTemplate(row.blueprint) };
}

export const previewTemplate: ProtectedCommand = {
  ...access,
  id: "configuration.template.preview@1",
  parse(raw) {
    const input = objectInput(raw);
    if (
      Object.keys(input).length !== 1 ||
      !isPlatformId(input.templateVersionId)
    )
      return rejectField();
    return { templateVersionId: input.templateVersionId };
  },
  async execute(tx, { input, effectId }) {
    const template = await readTemplate(tx, input.templateVersionId);
    await tx.query(
      "INSERT INTO op.template_previews (id,business_id,actor_id,template_version_id) VALUES ($1,$2,$3,$4)",
      [effectId, tx.businessId, tx.actorId, input.templateVersionId],
    );
    return {
      previewId: effectId,
      templateVersionId: input.templateVersionId,
      label: template.label,
      modules: template.modules.map(({ label, recordTypeLabel }) => ({
        label,
        recordTypeLabel,
      })),
      emptyTeams: template.teams,
      roles: template.roles.map(({ name }) => name),
      qrPurposes: template.qrPurposes.map(({ label, kind }) => ({
        label,
        kind,
      })),
    };
  },
};

export const applyTemplate: ProtectedCommand = {
  ...access,
  id: "configuration.template.apply@1",
  parse(raw) {
    const input = objectInput(raw);
    if (
      Object.keys(input).length !== 2 ||
      input.confirm !== true ||
      !isPlatformId(input.previewId)
    )
      return rejectField();
    return { previewId: input.previewId, confirm: true };
  },
  async execute(tx, { input, effectId }) {
    const preview = (
      await tx.query<{ template_version_id: string }>(
        "SELECT template_version_id FROM op.template_previews WHERE business_id=$1 AND actor_id=$2 AND id=$3",
        [tx.businessId, tx.actorId, input.previewId],
      )
    ).rows[0];
    if (!preview) throw new CommandFailure(403, "FORBIDDEN");
    const template = await readTemplate(tx, preview.template_version_id);
    const applied = await tx.query(
      `INSERT INTO op.template_applications (id,business_id,actor_id,preview_id)
       VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING`,
      [effectId, tx.businessId, tx.actorId, input.previewId],
    );
    if (!applied.rowCount)
      throw new CommandFailure(409, "TEMPLATE_ALREADY_APPLIED");

    const modules = [];
    for (const blueprint of template.modules)
      modules.push(await createModuleDraft(tx, blueprint, effectId));
    const teamIds = [];
    for (const name of template.teams) {
      const id = await allocatePlatformId(tx);
      await tx.query(
        "INSERT INTO op.business_teams (id,business_id,name) VALUES ($1,$2,$3)",
        [id, tx.businessId, name],
      );
      teamIds.push(id);
    }
    const roleIds = [];
    for (const { name, grants } of template.roles) {
      const id = await allocatePlatformId(tx);
      await tx.query(
        "INSERT INTO op.staff_roles (id,business_id,name) VALUES ($1,$2,$3)",
        [id, tx.businessId, name],
      );
      for (const { permission, resourceKind } of grants)
        await tx.query(
          "INSERT INTO op.staff_role_permissions (business_id,role_id,permission,resource_kind) VALUES ($1,$2,$3,$4)",
          [tx.businessId, id, permission, resourceKind],
        );
      roleIds.push(id);
    }
    const qrIds = [];
    for (const purpose of template.qrPurposes) {
      const id = await allocatePlatformId(tx);
      await tx.query(
        "INSERT INTO op.module_qr_purposes (id,business_id,module_id,purpose,label) VALUES ($1,$2,$3,$4,$5)",
        [
          id,
          tx.businessId,
          modules[purpose.module]!.id,
          purpose.kind,
          purpose.label,
        ],
      );
      qrIds.push(id);
    }
    return {
      applicationId: effectId,
      templateVersionId: preview.template_version_id,
      modules: modules.map(({ id, recordTypeId, version }) => ({
        id,
        recordTypeId,
        version,
      })),
      teamIds,
      roleIds,
      qrIds,
    };
  },
};
