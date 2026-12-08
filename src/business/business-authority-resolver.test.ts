import { deepStrictEqual, equal } from "node:assert/strict";
import { test } from "node:test";
import type { ReadOnlyQueries } from "./business-authority-resolver.js";
import { BusinessAuthorityResolver } from "./business-authority-resolver.js";
import {
  businessA as a,
  businessB as b,
  directoryFixture,
} from "./directory-fixture.js";
import { checkPolicyRules } from "./structured-policy.js";

test("structured ABAC uses bounded typed groups and denies missing required facts", () => {
  const condition = {
    kind: "any",
    items: [
      {
        kind: "compare",
        selector: "actorTeams",
        operator: "includes",
        value: "3A",
      },
      {
        kind: "all",
        items: [
          {
            kind: "compare",
            selector: "resourceOwnedByActor",
            operator: "equals",
            value: true,
          },
          {
            kind: "compare",
            selector: "resourceMinorUnits",
            operator: "at-most",
            value: "9007199254740993",
          },
        ],
      },
    ],
  };
  const allow = [{ effect: "allow", condition }];
  equal(
    checkPolicyRules(allow, {
      actorTeams: [],
      resourceOwnedByActor: true,
      resourceMinorUnits: 9007199254740993n,
    }),
    "allowed",
  );
  equal(
    checkPolicyRules(allow, {
      actorTeams: [],
      resourceOwnedByActor: true,
      resourceMinorUnits: 9007199254740994n,
    }),
    "denied",
  );
  equal(
    checkPolicyRules(allow, { actorTeams: ["3A"], resourceOwnedByActor: true }),
    "incomplete",
  );
  equal(
    checkPolicyRules(
      [
        {
          effect: "allow",
          condition: {
            kind: "compare",
            selector: "environment.exec",
            operator: "equals",
            value: true,
          },
        },
      ],
      {},
    ),
    "incomplete",
  );
});

test("current direct and team roles, policy versions and independent resource/field scope are enforced", async (t) => {
  const pool = await directoryFixture(t, async (db) => {
    await db.exec(`
      CREATE TABLE op.businesses (id text PRIMARY KEY, timezone text, status text);
      INSERT INTO op.businesses VALUES ('2A','Asia/Kolkata','active'),('2B','Asia/Kolkata','active');
      CREATE TABLE op.business_owners (business_id text, user_id text, revoked_at timestamptz);
      INSERT INTO op.business_owners VALUES ('2A','1A',NULL);
      CREATE TABLE op.staff_roles (id text PRIMARY KEY, business_id text, archived_at timestamptz);
      INSERT INTO op.staff_roles VALUES ('4A','2A',NULL),('4B','2B',NULL);
      CREATE TABLE op.staff_role_assignments (business_id text, person_id text, role_id text, revoked_at timestamptz);
      CREATE TABLE op.team_role_assignments (business_id text, team_id text, role_id text, revoked_at timestamptz);
      CREATE TABLE op.staff_role_permissions (business_id text, role_id text, permission text, resource_kind text, field_name text);
      INSERT INTO op.staff_role_permissions VALUES
        ('2A','4A','records.read','record',''),('2A','4A','records.read','record','amount'),('2B','4B','records.read','record','');
      CREATE TABLE op.authorization_versions (id text, business_id text, published_at timestamptz, superseded_at timestamptz);
      INSERT INTO op.authorization_versions VALUES ('8A','2A',clock_timestamp(),NULL),('8B','2A',NULL,NULL);
      CREATE TABLE op.authorization_rules (business_id text, version_id text, permission text, resource_kind text, field_name text, effect text, condition jsonb);
      CREATE TABLE op.fixture_records (business_id text, id text, state text, minor_units text, owner_id text);
      INSERT INTO op.fixture_records VALUES ('2A','9A','ready','100','1B'),('2A','9B','hidden',NULL,'1A'),('2B','9C','ready','100','1B');
      INSERT INTO op.business_people (id,business_id,name,user_id) VALUES ('3A','2A','Staff','1B');
      INSERT INTO op.person_capacities VALUES ('7A','2A','3A','staff',true);
      INSERT INTO op.business_teams VALUES ('5A','2A','Team');
      INSERT INTO op.business_team_members VALUES ('6A','2A','5A','3A');
      INSERT INTO op.team_role_assignments VALUES ('2A','5A','4A',NULL);
    `);
    await db.query(
      "INSERT INTO op.authorization_rules VALUES ('2A','8A','records.read','record','','deny',$1::jsonb)",
      [
        JSON.stringify({
          kind: "compare",
          selector: "resourceStatus",
          operator: "equals",
          value: "hidden",
        }),
      ],
    );
    await db.query(
      "INSERT INTO op.authorization_rules VALUES ('2A','8A','records.read','record','amount','allow',$1::jsonb)",
      [
        JSON.stringify({
          kind: "compare",
          selector: "resourceMinorUnits",
          operator: "at-most",
          value: "100",
        }),
      ],
    );
    await db.query(
      "INSERT INTO op.authorization_rules VALUES ('2A','8B','records.read','record','','deny',$1::jsonb)",
      [
        JSON.stringify({
          kind: "compare",
          selector: "resourceStatus",
          operator: "equals",
          value: "ready",
        }),
      ],
    );
    for (const table of [
      "businesses",
      "business_owners",
      "staff_roles",
      "staff_role_assignments",
      "team_role_assignments",
      "staff_role_permissions",
      "authorization_versions",
      "authorization_rules",
      "fixture_records",
    ]) {
      const scope = table === "businesses" ? "id" : "business_id";
      await db.exec(`
        GRANT SELECT ON op.${table} TO fixture_directory;
        ALTER TABLE op.${table} ENABLE ROW LEVEL SECURITY;
        ALTER TABLE op.${table} FORCE ROW LEVEL SECURITY;
        CREATE POLICY fixture_scope ON op.${table} TO fixture_directory
          USING (${scope} = nullif(current_setting('dailio.business_id', true), ''));
      `);
    }
  });

  const resolver = new BusinessAuthorityResolver(pool);
  const principal = { userId: "1B", active: true, caller: "operator" as const };
  const owner = { ...principal, userId: "1A" };
  const op = {
    permission: "records.read",
    resourceKind: "record",
    requiresRecord: true,
    allowedCallers: ["operator"] as const,
  };
  const denied = { allowed: false, code: "forbidden" };
  const load = async (sql: ReadOnlyQueries, businessId: string, id: string) => {
    const row = (
      await sql.query<{
        id: string;
        business_id: string;
        state: string;
        owner_id: string;
        minor_units: string | null;
      }>(
        "SELECT * FROM op.fixture_records WHERE business_id = $1 AND id = $2",
        [businessId, id],
      )
    ).rows[0];
    if (!row) return;
    return {
      businessId: row.business_id,
      resourceId: row.id,
      status: row.state,
      ownerUserId: row.owner_id,
      ...(row.minor_units ? { minorUnits: BigInt(row.minor_units) } : {}),
    };
  };

  deepStrictEqual(
    await resolver.evaluate(principal, a, op, { resourceId: "9A" }, load),
    { allowed: true, policyVersion: "8A" },
  );
  deepStrictEqual(
    await resolver.evaluate(
      principal,
      a,
      op,
      { resourceId: "9A", field: "amount" },
      load,
    ),
    { allowed: true, policyVersion: "8A" },
  );
  deepStrictEqual(
    await resolver.evaluate(
      principal,
      a,
      op,
      { resourceId: "9A", field: "secret" },
      load,
    ),
    denied,
  );
  deepStrictEqual(
    await resolver.evaluate(principal, a, op, { resourceId: "9B" }, load),
    denied,
  );
  deepStrictEqual(await resolver.evaluate(principal, a, op), denied);
  deepStrictEqual(
    await resolver.evaluate(
      principal,
      a,
      op,
      { resourceId: "9A", field: "amount" },
      async () => ({ businessId: a, resourceId: "9A", status: "ready" }),
    ),
    denied,
  );
  deepStrictEqual(
    await resolver.evaluate(principal, b, op, { resourceId: "9C" }, load),
    denied,
  );
  deepStrictEqual(
    await resolver.evaluate(owner, a, op, { resourceId: "9B" }, load),
    { allowed: true, policyVersion: null },
  );
  deepStrictEqual(
    await resolver.evaluate(owner, b, op, { resourceId: "9C" }, load),
    denied,
  );
  deepStrictEqual(
    await resolver.evaluate(owner, a, op, { resourceId: "9C" }, load),
    denied,
  );
  deepStrictEqual(
    await resolver.evaluate(
      owner,
      a,
      { ...op, permission: "platform.secret.read" },
      { resourceId: "9A" },
      load,
    ),
    denied,
  );
  deepStrictEqual(
    await resolver.evaluate(
      { ...principal, caller: "import" },
      a,
      op,
      { resourceId: "9A" },
      load,
    ),
    denied,
  );

  await pool.query("RESET ROLE");
  await pool.query(
    "UPDATE op.team_role_assignments SET revoked_at = clock_timestamp()",
  );
  await pool.query("SET ROLE fixture_directory");
  deepStrictEqual(
    await resolver.evaluate(principal, a, op, { resourceId: "9A" }, load),
    denied,
  );
  await pool.query("RESET ROLE");
  await pool.query(
    "INSERT INTO op.staff_role_assignments VALUES ('2A','3A','4A',NULL)",
  );
  await pool.query("SET ROLE fixture_directory");
  deepStrictEqual(
    await resolver.evaluate(principal, a, op, { resourceId: "9A" }, load),
    { allowed: true, policyVersion: "8A" },
  );
  await pool.query("RESET ROLE");
  await pool.query(
    "UPDATE op.business_people SET blocked_at = clock_timestamp() WHERE id = '3A'",
  );
  await pool.query("SET ROLE fixture_directory");
  deepStrictEqual(
    await resolver.evaluate(principal, a, op, { resourceId: "9A" }, load),
    denied,
  );
});
