import { deepStrictEqual, equal, notEqual, throws } from "node:assert/strict";
import { test } from "node:test";
import { withVerifiedBusinessContext } from "../platform/business-transaction.js";
import { configurationCommands } from "./command-catalogue.js";
import { configurationFixture } from "./definition-fixture.js";
import { parseTemplate } from "./templates.js";

const blueprint = {
  modules: [
    {
      label: "Closing",
      recordTypeLabel: "Check",
      fields: [{ label: "Completed", kind: "boolean" }],
    },
    { label: "Opening", recordTypeLabel: "Step", fields: [] },
  ],
  teams: ["Shift team"],
  roles: [{ name: "Checker", permissions: ["custom.records.read"] }],
  qrPurposes: [{ label: "Daily form", kind: "custom-form", module: 0 }],
};

test("portable template validation rejects identities, protected grants, source QR IDs and arbitrary extras", () => {
  for (const invalid of [
    { ...blueprint, people: ["2A"] },
    { ...blueprint, memberships: [{ personId: "3A" }] },
    { ...blueprint, roles: [{ name: "OWNER", permissions: [] }] },
    {
      ...blueprint,
      roles: [{ name: "Other", permissions: ["business.ownership.transfer"] }],
    },
    { ...blueprint, qrPurposes: [{ ...blueprint.qrPurposes[0], id: "99A" }] },
    { ...blueprint, teams: [{ name: "Real", members: ["1A"] }] },
    {
      ...blueprint,
      modules: [{ ...blueprint.modules[0], credentials: { secret: "test" } }],
    },
    { ...blueprint, records: [{ id: "9A" }] },
  ])
    throws(() => parseTemplate(invalid));
});

test("template preview and confirmed import create independent scoped drafts, teams and QR identifiers", async (t) => {
  const { pool, command } = await configurationFixture(
    t,
    configurationCommands,
    async (db) => {
      await db.exec(`
      ALTER TABLE op.staff_roles ADD COLUMN name text;
      ALTER TABLE op.staff_role_permissions ALTER COLUMN field_name SET DEFAULT '';
      GRANT INSERT ON op.staff_roles,op.staff_role_permissions TO fixture_directory;
      INSERT INTO op.business_owners VALUES ('2B','1A',NULL);
      INSERT INTO op.staff_role_permissions VALUES ('2A','4A','configuration.templates.apply','template','');
      CREATE TABLE op.template_versions(id text,label text,blueprint jsonb);
      CREATE TABLE op.template_previews(id text PRIMARY KEY,business_id text,actor_id text,template_version_id text,
        UNIQUE(business_id,actor_id,id));
      CREATE TABLE op.template_applications(id text PRIMARY KEY,business_id text,actor_id text,preview_id text,
        UNIQUE(business_id,actor_id,preview_id),
        FOREIGN KEY(business_id,actor_id,preview_id) REFERENCES op.template_previews(business_id,actor_id,id));
      CREATE TABLE op.module_qr_purposes(id text PRIMARY KEY,business_id text,module_id text,purpose text,label text);
      GRANT SELECT ON op.template_versions,op.template_previews,op.module_qr_purposes TO fixture_directory;
      GRANT INSERT ON op.template_previews,op.template_applications,op.module_qr_purposes TO fixture_directory;
    `);
      await db.query(
        "INSERT INTO op.template_versions VALUES ('50A','Opening and closing',$1::jsonb),('50B','Invalid',$2::jsonb)",
        [
          JSON.stringify(blueprint),
          JSON.stringify({ ...blueprint, liveGrants: ["1C"] }),
        ],
      );
      for (const table of [
        "template_previews",
        "template_applications",
        "module_qr_purposes",
      ]) {
        const actor =
          table === "module_qr_purposes"
            ? ""
            : " AND actor_id=current_setting('dailio.actor_id',true)";
        await db.exec(`ALTER TABLE op.${table} ENABLE ROW LEVEL SECURITY;
      ALTER TABLE op.${table} FORCE ROW LEVEL SECURITY;
      CREATE POLICY fixture_scope ON op.${table} TO fixture_directory
        USING (business_id=current_setting('dailio.business_id',true)${actor})
        WITH CHECK (business_id=current_setting('dailio.business_id',true)${actor});`);
      }
    },
  );
  const preview = async (key: string) =>
    command("2A", "configuration.template.preview", key, {
      input: { templateVersionId: "50A" },
    });
  const apply = (
    business: string,
    previewId: string,
    key: string,
    actor: "owner" | "staff" = "owner",
  ) =>
    command(
      business,
      "configuration.template.apply",
      key,
      { input: { previewId, confirm: true } },
      actor,
    );
  equal(
    (
      await command(
        "2A",
        "configuration.template.preview",
        "invalid-portable-blueprint",
        { input: { templateVersionId: "50B" } },
      )
    ).status,
    422,
  );
  const firstPreview = await preview("preview-template-001");
  equal(firstPreview.status, 200);
  const planned = (await firstPreview.json()) as {
    previewId: string;
    emptyTeams: string[];
  };
  deepStrictEqual(planned.emptyTeams, ["Shift team"]);
  equal(
    (
      await command(
        "2A",
        "configuration.template.apply",
        "apply-unconfirmed-01",
        { input: { previewId: planned.previewId, confirm: false } },
      )
    ).status,
    422,
  );
  equal(
    (await apply("2B", planned.previewId, "apply-cross-tenant-01")).status,
    403,
  );
  equal(
    (await apply("2A", planned.previewId, "apply-wrong-actor-01", "staff"))
      .status,
    403,
  );

  const first = await apply("2A", planned.previewId, "apply-template-01");
  equal(first.status, 200);
  type Copied = {
    modules: { id: string; recordTypeId: string }[];
    qrIds: string[];
    teamIds: string[];
    roleIds: string[];
  };
  const result = (await first.json()) as Copied;
  equal(result.modules.length, 2);
  deepStrictEqual(
    await (await apply("2A", planned.previewId, "apply-template-01")).json(),
    result,
  );
  equal(
    (await apply("2A", planned.previewId, "apply-duplicate-01")).status,
    409,
  );

  const nextPreview = (await (
    await preview("preview-template-002")
  ).json()) as { previewId: string };
  const another = (await (
    await apply("2A", nextPreview.previewId, "apply-template-02")
  ).json()) as Copied;
  notEqual(another.modules[0]?.id, result.modules[0]?.id);
  notEqual(another.modules[0]?.recordTypeId, result.modules[0]?.recordTypeId);
  notEqual(another.qrIds[0], result.qrIds[0]);
  notEqual(another.teamIds[0], result.teamIds[0]);
  notEqual(another.roleIds[0], result.roleIds[0]);
  await withVerifiedBusinessContext(
    pool,
    { businessId: "2A", actorId: "1A", caller: "operator" },
    async (tx) => {
      equal(
        (
          await tx.query(
            "SELECT id FROM op.business_team_members WHERE business_id=$1",
            ["2A"],
          )
        ).rowCount,
        0,
      );
      equal(
        (
          await tx.query(
            "SELECT role_id FROM op.staff_role_assignments WHERE business_id=$1 AND role_id=$2",
            ["2A", result.roleIds[0]],
          )
        ).rowCount,
        0,
      );
      equal(
        (
          await tx.query(
            "SELECT revision FROM op.module_publications WHERE business_id=$1 AND module_id=$2",
            ["2A", result.modules[0]?.id],
          )
        ).rowCount,
        0,
      );
      deepStrictEqual(
        (
          await tx.query(
            "SELECT module_id,purpose FROM op.module_qr_purposes WHERE business_id=$1 AND id=$2",
            ["2A", result.qrIds[0]],
          )
        ).rows,
        [{ module_id: result.modules[0]?.id, purpose: "custom-form" }],
      );
    },
  );
});
