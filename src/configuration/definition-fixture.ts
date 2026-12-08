import type { PGlite } from "@electric-sql/pglite";
import { randomBytes } from "node:crypto";
import type { AddressInfo, Server } from "node:net";
import type { TestContext } from "node:test";
import { directoryFixture } from "../business/directory-fixture.js";
import { createApplication } from "../api/application.js";
import {
  ProtectedCommands,
  type ProtectedCommand,
} from "../platform/protected-commands.js";

export async function configurationFixture(
  t: TestContext,
  catalogue: readonly ProtectedCommand[],
  extend?: (db: PGlite) => Promise<void>,
) {
  const pool = await directoryFixture(t, async (db) => {
    await db.exec(`
      CREATE TABLE op.businesses (id text PRIMARY KEY, timezone text, status text);
      INSERT INTO op.businesses VALUES ('2A','Asia/Kolkata','active'),('2B','Asia/Kolkata','active');
      CREATE TABLE op.business_owners (business_id text,user_id text,revoked_at timestamptz);
      INSERT INTO op.business_owners VALUES ('2A','1A',NULL),('2B','1B',NULL);
      CREATE TABLE op.staff_roles (id text PRIMARY KEY,business_id text,archived_at timestamptz);
      INSERT INTO op.staff_roles VALUES ('4A','2A',NULL);
      CREATE TABLE op.staff_role_assignments (business_id text,person_id text,role_id text,revoked_at timestamptz);
      INSERT INTO op.staff_role_assignments VALUES ('2A','3A','4A',NULL);
      CREATE TABLE op.team_role_assignments (business_id text,team_id text,role_id text,revoked_at timestamptz);
      CREATE TABLE op.staff_role_permissions (business_id text,role_id text,permission text,resource_kind text,field_name text);
      INSERT INTO op.staff_role_permissions VALUES
        ('2A','4A','configuration.fields.rename','module',''),('2A','4A','configuration.fields.rename','module','7A');
      CREATE TABLE op.authorization_versions (id text,business_id text,published_at timestamptz,superseded_at timestamptz);
      CREATE TABLE op.authorization_rules (business_id text,version_id text,permission text,resource_kind text,field_name text,effect text,condition jsonb);
      INSERT INTO op.business_people (id,business_id,name,user_id) VALUES ('3A','2A','Builder','1C');
      INSERT INTO op.person_capacities VALUES ('3B','2A','3A','staff',true);
      CREATE TABLE op.config_modules (id text PRIMARY KEY,business_id text, UNIQUE(business_id,id));
      INSERT INTO op.config_modules VALUES ('6A','2A'),('6B','2B');
      CREATE TABLE op.custom_record_types (
        id text PRIMARY KEY,business_id text,module_id text,label text,UNIQUE(business_id,id),UNIQUE(business_id,module_id,id),
        FOREIGN KEY(business_id,module_id) REFERENCES op.config_modules(business_id,id));
      INSERT INTO op.custom_record_types VALUES ('10A','2A','6A','Item'),('10B','2B','6B','Item');
      CREATE TABLE op.module_fields (id text PRIMARY KEY,business_id text,module_id text,record_type_id text,kind text,
        FOREIGN KEY(business_id,module_id,record_type_id) REFERENCES op.custom_record_types(business_id,module_id,id),
        UNIQUE(business_id,module_id,id),UNIQUE(business_id,module_id,record_type_id,id),
        FOREIGN KEY(business_id,module_id) REFERENCES op.config_modules(business_id,id));
      INSERT INTO op.module_fields VALUES ('7A','2A','6A','10A','short-text'),('7C','2A','6A','10A','boolean'),('7B','2B','6B','10B','short-text');
      CREATE TABLE op.module_revisions (business_id text,module_id text,revision integer,label text,created_by text,
        changed_by text, effect_id text,UNIQUE(business_id,module_id,effect_id),change_kind text,target_field_id text,fields jsonb NOT NULL,stages jsonb DEFAULT '[]',
        PRIMARY KEY(business_id,module_id,revision),
        FOREIGN KEY(business_id,module_id) REFERENCES op.config_modules(business_id,id),
        FOREIGN KEY(business_id,module_id,target_field_id) REFERENCES op.module_fields(business_id,module_id,id),
        FOREIGN KEY(business_id,changed_by,effect_id) REFERENCES op.directory_commands(business_id,actor_id,id)
          DEFERRABLE INITIALLY DEFERRED);
      INSERT INTO op.module_revisions (business_id,module_id,revision,label,created_by,fields) VALUES
        ('2A','6A',1,'Checklist','1A','{"7A":{"label":"Original","archived":false},"7C":{"label":"Complete","archived":false}}'),
        ('2B','6B',1,'Foreign','1B','{"7B":{"label":"Foreign","archived":false}}');
      CREATE TABLE op.module_publications (business_id text,module_id text,revision integer,
        PRIMARY KEY(business_id,module_id,revision),
        FOREIGN KEY(business_id,module_id,revision) REFERENCES op.module_revisions(business_id,module_id,revision));
      INSERT INTO op.module_publications VALUES ('2A','6A',1),('2B','6B',1);
      CREATE TABLE op.fixture_custom_records (id text PRIMARY KEY,business_id text,module_id text,revision integer,values jsonb,
        FOREIGN KEY(business_id,module_id,revision) REFERENCES op.module_publications(business_id,module_id,revision));
      INSERT INTO op.fixture_custom_records VALUES ('9A','2A','6A',1,'{"7A":"Retained value"}');
      GRANT INSERT ON op.config_modules,op.custom_record_types,op.module_fields,op.module_revisions TO fixture_directory;
    `);
    for (const table of [
      "businesses",
      "business_owners",
      "staff_roles",
      "staff_role_assignments",
      "team_role_assignments",
      "staff_role_permissions",
      "authorization_versions",
      "authorization_rules",
      "config_modules",
      "custom_record_types",
      "module_fields",
      "module_revisions",
      "module_publications",
      "fixture_custom_records",
    ]) {
      const scope = table === "businesses" ? "id" : "business_id";
      const writeCheck =
        table === "module_revisions"
          ? " AND changed_by=nullif(current_setting('dailio.actor_id',true),'')"
          : "";
      await db.exec(`
        GRANT SELECT ON op.${table} TO fixture_directory;
        ALTER TABLE op.${table} ENABLE ROW LEVEL SECURITY;
        ALTER TABLE op.${table} FORCE ROW LEVEL SECURITY;
        CREATE POLICY fixture_scope ON op.${table} TO fixture_directory
          USING (${scope}=nullif(current_setting('dailio.business_id',true),''))
          WITH CHECK (${scope}=nullif(current_setting('dailio.business_id',true),'')${writeCheck});
      `);
    }
    await extend?.(db);
  });
  const tokens = {
    owner: randomBytes(32).toString("base64url"),
    staff: randomBytes(32).toString("base64url"),
    secondStaff: randomBytes(32).toString("base64url"),
  };
  const sessions = {
    async authenticate(token: unknown) {
      if (token === tokens.owner) return { userId: "1A", sessionId: "8A" };
      if (token === tokens.staff) return { userId: "1C", sessionId: "8B" };
      if (token === tokens.secondStaff)
        return { userId: "1D", sessionId: "8C" };
      return undefined;
    },
  };
  const app = await createApplication(
    undefined,
    {
      commands: new ProtectedCommands(pool, catalogue),
      sessions,
    },
    { pool, sessions, cursorKey: randomBytes(32) },
    undefined,
    { sessions, discoveryPool: pool, businessPool: pool },
  );
  t.after(() => app.close());
  await app.listen(0, "127.0.0.1");
  const { port } = (app.getHttpServer() as Server).address() as AddressInfo;
  return {
    pool,
    workspace(
      businessId: string,
      suffix = "",
      actor: keyof typeof tokens = "owner",
    ) {
      return fetch(
        `http://127.0.0.1:${port}/v1/operator/businesses/${businessId}/workspace${suffix}`,
        { headers: { Authorization: "Bearer " + tokens[actor] } },
      );
    },
    diff(
      businessId: string,
      moduleId: string,
      field?: string,
      actor: keyof typeof tokens | null = "owner",
    ) {
      const suffix = field ? "?field=" + encodeURIComponent(field) : "";
      return fetch(
        `http://127.0.0.1:${port}/v1/businesses/${businessId}/configuration/modules/${moduleId}/diff` +
          suffix,
        { headers: actor ? { Authorization: "Bearer " + tokens[actor] } : {} },
      );
    },
    query(
      businessId: string,
      typeId: string,
      body: object,
      actor: keyof typeof tokens | null = "owner",
    ) {
      return fetch(
        `http://127.0.0.1:${port}/v1/businesses/${businessId}/custom-record-types/${typeId}/records/query`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(actor ? { Authorization: "Bearer " + tokens[actor] } : {}),
          },
          body: JSON.stringify(body),
        },
      );
    },
    calculation(
      businessId: string,
      recordId: string,
      fieldId: string,
      actor: keyof typeof tokens | null = "owner",
    ) {
      return fetch(
        `http://127.0.0.1:${port}/v1/businesses/${businessId}/custom-records/${recordId}/calculations/${fieldId}`,
        {
          headers: actor ? { Authorization: "Bearer " + tokens[actor] } : {},
        },
      );
    },
    incoming(
      businessId: string,
      recordId: string,
      actor: keyof typeof tokens | null = "owner",
    ) {
      return fetch(
        `http://127.0.0.1:${port}/v1/businesses/${businessId}/custom-records/${recordId}/incoming-relationships`,
        {
          headers: actor ? { Authorization: "Bearer " + tokens[actor] } : {},
        },
      );
    },
    command(
      business: string,
      name: string,
      key: string,
      body: object,
      actor: keyof typeof tokens | null = "owner",
    ) {
      return fetch(
        `http://127.0.0.1:${port}/v1/businesses/${business}/commands/${name}@1`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": key,
            ...(actor ? { Authorization: "Bearer " + tokens[actor] } : {}),
          },
          body: JSON.stringify(body),
        },
      );
    },
  };
}
