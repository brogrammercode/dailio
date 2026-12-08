import { deepStrictEqual, equal } from "node:assert/strict";
import { randomBytes } from "node:crypto";
import type { AddressInfo, Server } from "node:net";
import { test } from "node:test";
import { directoryFixture } from "../business/directory-fixture.js";
import type { PostgresPool } from "../platform/postgres-transaction.js";
import { createApplication } from "./application.js";

test("operator discovery and context return only currently authorized Businesses", async (t) => {
  const pool = await directoryFixture(t, async (db) => {
    await db.exec(`
      CREATE ROLE fixture_discovery NOLOGIN NOSUPERUSER NOBYPASSRLS;
      GRANT fixture_discovery TO fixture_directory;
      GRANT USAGE ON SCHEMA op TO fixture_discovery;
      CREATE TABLE op.businesses(id text PRIMARY KEY,name text,status text,timezone text);
      INSERT INTO op.businesses VALUES ('2A','Owner Business','active','Asia/Kolkata'),('2B','Staff Business','active','Asia/Kolkata'),
        ('2C','Customer only','active','Asia/Kolkata'),('2D','Blocked','active','Asia/Kolkata'),('2E','Draft','draft','Asia/Kolkata');
      CREATE TABLE op.business_owners(business_id text,user_id text,revoked_at timestamptz);
      INSERT INTO op.business_owners VALUES ('2A','1A',NULL),('2C','1C',NULL),('2D','1A',NULL),('2E','1A',NULL);
      INSERT INTO op.business_people (id,business_id,name,user_id,blocked_at) VALUES
        ('3A','2B','Staff','1A',NULL),('3B','2C','Customer','1A',NULL),('3C','2D','Blocked','1A',clock_timestamp());
      INSERT INTO op.person_capacities VALUES ('4A','2B','3A','staff',true),('4B','2C','3B','customer',true);
      CREATE TABLE op.staff_roles(id text,business_id text,archived_at timestamptz);
      CREATE TABLE op.staff_role_assignments(business_id text,person_id text,role_id text,revoked_at timestamptz);
      CREATE TABLE op.team_role_assignments(business_id text,team_id text,role_id text,revoked_at timestamptz);
      CREATE TABLE op.staff_role_permissions(business_id text,role_id text,permission text,resource_kind text,field_name text);
      CREATE TABLE op.authorization_versions(id text,business_id text,published_at timestamptz,superseded_at timestamptz);
      CREATE TABLE op.authorization_rules(business_id text,version_id text,permission text,resource_kind text,field_name text,effect text,condition jsonb);
CREATE POLICY discovery_self_owners ON op.business_owners FOR SELECT TO fixture_discovery
  USING (user_id=nullif(current_setting('dailio.actor_id',true),''));
CREATE POLICY discovery_self_people ON op.business_people FOR SELECT TO fixture_discovery
  USING (user_id=nullif(current_setting('dailio.actor_id',true),''));
CREATE POLICY discovery_self_capacities ON op.person_capacities FOR SELECT TO fixture_discovery
  USING (capacity='staff' AND active AND EXISTS (
    SELECT 1 FROM op.business_people AS person WHERE person.business_id=person_capacities.business_id
      AND person.id=person_capacities.entity_id AND person.user_id=nullif(current_setting('dailio.actor_id',true),'')
      AND person.blocked_at IS NULL AND person.archived_at IS NULL
  ));
CREATE POLICY discovery_operator_businesses ON op.businesses FOR SELECT TO fixture_discovery
  USING (status='active' AND (EXISTS (
      SELECT 1 FROM op.business_owners AS owner WHERE owner.business_id=businesses.id
        AND owner.user_id=nullif(current_setting('dailio.actor_id',true),'') AND owner.revoked_at IS NULL
    ) OR EXISTS (
      SELECT 1 FROM op.business_people AS person JOIN op.person_capacities AS capacity
        ON capacity.business_id=person.business_id AND capacity.entity_id=person.id
      WHERE person.business_id=businesses.id AND person.user_id=nullif(current_setting('dailio.actor_id',true),'')
        AND person.blocked_at IS NULL AND person.archived_at IS NULL AND capacity.capacity='staff' AND capacity.active
    )) AND NOT EXISTS (
      SELECT 1 FROM op.business_people AS person WHERE person.business_id=businesses.id
        AND person.user_id=nullif(current_setting('dailio.actor_id',true),'') AND person.blocked_at IS NOT NULL
    ));
GRANT SELECT (id,name,status) ON op.businesses TO fixture_discovery;
GRANT SELECT (business_id,user_id,revoked_at) ON op.business_owners TO fixture_discovery;
GRANT SELECT (id,business_id,user_id,blocked_at,archived_at) ON op.business_people TO fixture_discovery;
GRANT SELECT (business_id,entity_id,capacity,active) ON op.person_capacities TO fixture_discovery;

    `);
    for (const name of [
      "businesses",
      "business_owners",
      "staff_roles",
      "staff_role_assignments",
      "team_role_assignments",
      "staff_role_permissions",
      "authorization_versions",
      "authorization_rules",
    ]) {
      await db.exec(`GRANT SELECT ON op.${name} TO fixture_directory;
        ALTER TABLE op.${name} ENABLE ROW LEVEL SECURITY; ALTER TABLE op.${name} FORCE ROW LEVEL SECURITY;
        CREATE POLICY fixture_scope ON op.${name} TO fixture_directory
          USING (${name === "businesses" ? "id" : "business_id"}=current_setting('dailio.business_id',true));`);
    }
  });
  const discoveryPool: PostgresPool = {
    async connect() {
      const client = await pool.connect();
      const scoped = client.query.bind(client);
      // The fixture shares one PGlite session. Production uses a dedicated discovery login.
      client.query = (async (query: string, args?: unknown[]) => {
        const result = await scoped(query, args);
        if (query === "BEGIN") await scoped("SET LOCAL ROLE fixture_discovery");
        return result;
      }) as typeof client.query;
      const release = client.release.bind(client);
      client.release = (error?) => {
        client.query = scoped;
        client.release = release;
        release(error);
      };
      return client;
    },
  };
  const token = randomBytes(32).toString("base64url");
  const sessions = {
    async authenticate(value: unknown) {
      return value === token ? { userId: "1A", sessionId: "7A" } : undefined;
    },
  };
  const app = await createApplication(
    undefined,
    undefined,
    undefined,
    undefined,
    { sessions, discoveryPool, businessPool: pool },
  );
  t.after(() => app.close());
  await app.listen(0, "127.0.0.1");
  const port = (app.getHttpServer() as Server).address() as AddressInfo;
  const get = (path: string, auth = true) =>
    fetch(`http://127.0.0.1:${port.port}/v1/operator/businesses${path}`, {
      headers: auth ? { Authorization: "Bearer " + token } : {},
    });
  equal((await get("", false)).status, 401);
  deepStrictEqual(await (await get("")).json(), {
    items: [
      { id: "2A", name: "Owner Business" },
      { id: "2B", name: "Staff Business" },
    ],
    next: null,
  });
  deepStrictEqual(await (await get("?after=2A")).json(), {
    items: [{ id: "2B", name: "Staff Business" }],
    next: null,
  });
  deepStrictEqual(await (await get("/2A/context")).json(), {
    id: "2A",
    name: "Owner Business",
    navigation: ["workspace", "builder"],
  });
  deepStrictEqual(await (await get("/2B/context")).json(), {
    id: "2B",
    name: "Staff Business",
    navigation: ["workspace"],
  });
  for (const id of ["2C", "2D", "2E"])
    equal((await get("/" + id + "/context")).status, 403);
});
