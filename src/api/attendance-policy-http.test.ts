import { deepStrictEqual, equal } from "node:assert/strict";
import { randomBytes } from "node:crypto";
import type { AddressInfo, Server } from "node:net";
import { test } from "node:test";
import {
  attendanceMethodsSatisfied,
  type AttendancePolicySnapshot,
} from "../attendance/attendance-policy.js";
import { configurationCommands } from "../configuration/command-catalogue.js";
import { configurationFixture } from "../configuration/definition-fixture.js";
import { createApplication } from "./application.js";

test("published attendance policies resolve defaults, direct and team roles, ambiguity and person overrides", async (t) => {
  let assignTie = async () => {};
  let changeTimezone = async () => {};
  const { pool, command } = await configurationFixture(
    t,
    configurationCommands,
    async (db) => {
      await db.exec(`
      INSERT INTO op.staff_roles VALUES ('4B','2A',NULL),('4C','2A',NULL),('4Z','2B',NULL);
      INSERT INTO op.business_people (id,business_id,name,user_id) VALUES ('3Z','2B','Foreign','1B');
      INSERT INTO op.business_teams VALUES ('8A','2A','Closing team');
      INSERT INTO op.business_team_members VALUES ('8B','2A','8A','3A');
      INSERT INTO op.team_role_assignments VALUES ('2A','8A','4B',NULL);
      CREATE TABLE op.attendance_policy_versions(id text PRIMARY KEY,business_id text,binding_kind text,binding_id text,
        revision int,priority int,rules jsonb,published_by text,effect_id text UNIQUE,
        UNIQUE(business_id,binding_kind,binding_id,revision),
        FOREIGN KEY(business_id,published_by,effect_id) REFERENCES op.directory_commands(business_id,actor_id,id)
          DEFERRABLE INITIALLY DEFERRED);
      GRANT SELECT,INSERT ON op.attendance_policy_versions TO fixture_directory;
      ALTER TABLE op.attendance_policy_versions ENABLE ROW LEVEL SECURITY;
      ALTER TABLE op.attendance_policy_versions FORCE ROW LEVEL SECURITY;
      CREATE POLICY attendance_policy_scope ON op.attendance_policy_versions TO fixture_directory
        USING(business_id=current_setting('dailio.business_id',true))
        WITH CHECK(business_id=current_setting('dailio.business_id',true) AND published_by=current_setting('dailio.actor_id',true));
    `);
      const asAdmin = async (sql: string) =>
        db.transaction(async (tx) => {
          await tx.exec("SET LOCAL ROLE NONE");
          await tx.exec(sql);
        });
      assignTie = () =>
        asAdmin(
          "INSERT INTO op.staff_role_assignments VALUES ('2A','3A','4C',NULL)",
        );
      changeTimezone = () =>
        asAdmin(
          "UPDATE op.businesses SET timezone='America/New_York' WHERE id='2A'",
        );
    },
  );
  const owner = randomBytes(32).toString("base64url");
  const staff = randomBytes(32).toString("base64url");
  const app = await createApplication(
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    {
      attendancePolicy: {
        pool,
        sessions: {
          async authenticate(key) {
            return key === owner
              ? { userId: "1A", sessionId: "9A" }
              : key === staff
                ? { userId: "1C", sessionId: "9B" }
                : undefined;
          },
        },
      },
    },
  );
  t.after(() => app.close());
  await app.listen(0, "127.0.0.1");
  const { port } = (app.getHttpServer() as Server).address() as AddressInfo;
  const resolved = (person = "3A", business = "2A", key = owner) =>
    fetch(
      `http://127.0.0.1:${port}/v1/businesses/${business}/attendance/people/${person}/policy`,
      { headers: { Authorization: "Bearer " + key } },
    );
  const snapshot = async () => {
    const result = await resolved();
    equal(result.status, 200);
    return (await result.json()) as AttendancePolicySnapshot;
  };
  const rules = {
    checkIn: { all: ["confirmation"], any: [["location", "selfie"]] },
    checkOut: { all: ["qr"], any: [] },
    location: {
      latitudeE6: 19_100_000,
      longitudeE6: 73_100_000,
      radiusMeters: 100,
      maxAccuracyMeters: 50,
      maxAgeSeconds: 45,
    },
    selfieMaxAgeSeconds: 120,
  };
  const roleRules = {
    checkIn: { all: ["qr"], any: [] },
    checkOut: { all: ["confirmation"], any: [] },
  };
  const publish = (
    key: string,
    input: object,
    actor: "owner" | "staff" = "owner",
  ) =>
    command(
      "2A",
      "attendance.policy.publish",
      "attendance-" + key,
      { input },
      actor,
    );

  equal((await resolved()).status, 409);
  equal((await resolved("3Z")).status, 403);
  equal((await resolved("3Z", "2B")).status, 403);
  equal((await resolved("3A", "2A", staff)).status, 403);
  const defaults = { scope: "business", expectedRevision: 0, rules };
  equal((await publish("staff-denied", defaults, "staff")).status, 403);
  equal(
    (
      await publish("invalid-biometric", {
        ...defaults,
        rules: { ...rules, checkIn: { all: ["fingerprint"], any: [] } },
      })
    ).status,
    422,
  );
  const first = await publish("default", defaults);
  equal(first.status, 200);
  const firstVersion = await first.json();
  deepStrictEqual(
    await (await publish("default", defaults)).json(),
    firstVersion,
  );
  equal(
    (await publish("default", { ...defaults, rules: roleRules })).status,
    409,
  );
  equal((await publish("stale", defaults)).status, 412);
  const pinned = await snapshot();
  equal(pinned.source, "business");
  equal(pinned.timezone, "Asia/Kolkata");
  equal(
    attendanceMethodsSatisfied(
      pinned.rules.checkIn,
      new Set(["confirmation", "location"]),
    ),
    true,
  );
  equal(
    attendanceMethodsSatisfied(
      pinned.rules.checkIn,
      new Set(["confirmation", "selfie"]),
    ),
    true,
  );
  equal(
    attendanceMethodsSatisfied(
      pinned.rules.checkIn,
      new Set(["location", "selfie"]),
    ),
    false,
  );
  equal(
    attendanceMethodsSatisfied(pinned.rules.checkOut, new Set(["location"])),
    false,
  );
  equal(
    attendanceMethodsSatisfied(pinned.rules.checkOut, new Set(["qr"])),
    true,
  );

  const role = (targetId: string, priority: number, expectedRevision = 0) => ({
    scope: "role",
    targetId,
    priority,
    expectedRevision,
    rules: roleRules,
  });
  equal((await publish("foreign-role", role("4Z", 20))).status, 403);
  equal((await publish("direct-role", role("4A", 10))).status, 200);
  equal((await snapshot()).source, "role");
  const team = await publish("team-role", role("4B", 20));
  equal(team.status, 200);
  equal(
    (await snapshot()).policyId,
    ((await team.json()) as { id: string }).id,
  );
  equal((await publish("ambiguous-role", role("4A", 20, 1))).status, 409);
  equal((await publish("unassigned-role", role("4C", 20))).status, 200);
  await assignTie();
  const tied = await resolved();
  equal(tied.status, 409);
  equal(
    ((await tied.json()) as { code: string }).code,
    "ATTENDANCE_POLICY_AMBIGUOUS",
  );
  equal(
    (
      await publish("foreign-person", {
        scope: "person",
        targetId: "3Z",
        expectedRevision: 0,
        rules,
      })
    ).status,
    403,
  );
  equal(
    (
      await publish("person-override", {
        scope: "person",
        targetId: "3A",
        expectedRevision: 0,
        rules: roleRules,
      })
    ).status,
    200,
  );
  await changeTimezone();
  const latest = await snapshot();
  equal(latest.source, "person");
  equal(latest.timezone, "America/New_York");
  equal(pinned.timezone, "Asia/Kolkata");
  deepStrictEqual(pinned.rules.checkOut, { all: ["qr"], any: [] });
  deepStrictEqual(latest.rules.checkOut, { all: ["confirmation"], any: [] });
});
