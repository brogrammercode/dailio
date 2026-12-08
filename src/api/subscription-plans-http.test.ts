import { deepStrictEqual, equal, notEqual } from "node:assert/strict";
import { randomBytes } from "node:crypto";
import type { AddressInfo, Server } from "node:net";
import { test } from "node:test";
import { configurationCommands } from "../configuration/command-catalogue.js";
import { configurationFixture } from "../configuration/definition-fixture.js";
import { createApplication } from "./application.js";

test("operational subscription drafts keep exact INR terms from immutable plan versions", async (t) => {
  let count = async () => ({});
  const { pool, command } = await configurationFixture(
    t,
    configurationCommands,
    async (db) => {
      await db.exec(`
      INSERT INTO op.business_people(id,business_id,name,user_id) VALUES ('15A','2A','Synthetic customer','1E'),('15B','2B','Foreign customer','1F');
      INSERT INTO op.person_capacities VALUES ('16A','2A','15A','customer',true),('16B','2B','15B','customer',true);
      CREATE TABLE op.subscription_plans(id text PRIMARY KEY,business_id text,created_by text,UNIQUE(business_id,id));
      CREATE TABLE op.subscription_plan_versions(id text PRIMARY KEY,business_id text,plan_id text,revision int,label text,
        currency text,price_minor bigint,duration_unit text,duration_count int,authored_by text,effect_id text UNIQUE,
        UNIQUE(business_id,plan_id,revision), UNIQUE(business_id,plan_id,id),
        FOREIGN KEY(business_id,plan_id) REFERENCES op.subscription_plans(business_id,id),
        FOREIGN KEY(business_id,authored_by,effect_id) REFERENCES op.directory_commands(business_id,actor_id,id) DEFERRABLE INITIALLY DEFERRED);
      CREATE TABLE op.subscriptions(id text PRIMARY KEY,business_id text,person_id text,plan_id text,plan_version_id text,
        state text DEFAULT 'draft',starts_on date,terms_snapshot jsonb,created_by text,effect_id text UNIQUE,
        FOREIGN KEY(business_id,person_id) REFERENCES op.business_people(business_id,id),
        FOREIGN KEY(business_id,plan_id,plan_version_id) REFERENCES op.subscription_plan_versions(business_id,plan_id,id),
        FOREIGN KEY(business_id,created_by,effect_id) REFERENCES op.directory_commands(business_id,actor_id,id) DEFERRABLE INITIALLY DEFERRED);
    `);
      for (const table of [
        "subscription_plans",
        "subscription_plan_versions",
        "subscriptions",
      ]) {
        await db.exec(`GRANT SELECT,INSERT ON op.${table} TO fixture_directory;
        ALTER TABLE op.${table} ENABLE ROW LEVEL SECURITY;
        ALTER TABLE op.${table} FORCE ROW LEVEL SECURITY;
        CREATE POLICY scope ON op.${table} TO fixture_directory USING(business_id=current_setting('dailio.business_id',true))
          WITH CHECK(business_id=current_setting('dailio.business_id',true));`);
      }
      count = () =>
        db.transaction(async (tx) => {
          await tx.exec("SET LOCAL ROLE NONE");
          return (
            await tx.query(`SELECT (SELECT count(*)::int FROM op.subscription_plans) AS plans,
        (SELECT count(*)::int FROM op.subscription_plan_versions) AS versions,
        (SELECT count(*)::int FROM op.subscriptions WHERE state='draft') AS drafts,
        (SELECT count(*)::int FROM op.directory_audit WHERE event='subscription_drafted') AS audits`)
          ).rows[0] as object;
        });
    },
  );
  const owner = randomBytes(32).toString("base64url");
  const foreign = randomBytes(32).toString("base64url");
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
      subscriptionRead: {
        pool,
        sessions: {
          async authenticate(token) {
            const userId =
              token === owner
                ? "1A"
                : token === foreign
                  ? "1B"
                  : token === staff
                    ? "1C"
                    : undefined;
            return userId ? { sessionId: "19A", userId } : undefined;
          },
        },
      },
    },
  );
  t.after(() => app.close());
  await app.listen(0, "127.0.0.1");
  const { port } = (app.getHttpServer() as Server).address() as AddressInfo;
  const query = (suffix: string, key = owner, business = "2A") => {
    return fetch(
      `http://127.0.0.1:${port}/v1/businesses/${business}/subscriptions/${suffix}`,
      { headers: { Authorization: "Bearer " + key } },
    );
  };
  const price = { currency: "INR", minorUnits: "9007199254740993" };
  const initial = {
    label: "Synthetic plan",
    price,
    duration: { unit: "month", count: 1 },
  };
  const create = (
    key: string,
    input: object,
    actor: "owner" | "staff" = "owner",
  ) =>
    command(
      "2A",
      "subscription.plan.create",
      "subscription-test-" + key,
      { input },
      actor,
    );
  for (const [index, invalid] of [
    "1.25",
    "01",
    "-1",
    "9223372036854775808",
    999,
  ].entries())
    equal(
      (
        await create("invalid-" + index, {
          ...initial,
          price: { ...price, minorUnits: invalid },
        })
      ).status,
      422,
    );
  equal(
    (
      await create("wrong-currency", {
        ...initial,
        price: { ...price, currency: "USD" },
      })
    ).status,
    422,
  );
  equal((await create("staff", initial, "staff")).status, 403);
  const created = await create("create", initial);
  equal(created.status, 200);
  const plan = (await created.json()) as {
    id: string;
    versionId: string;
    revision: number;
    price: object;
  };
  deepStrictEqual(plan.price, price);
  deepStrictEqual(await (await create("create", initial)).json(), plan);
  equal((await query("plans/" + plan.id, foreign, "2B")).status, 403);
  equal((await query("plans/" + plan.id, staff)).status, 403);
  const assign = (
    key: string,
    revision: number,
    personId = "15A",
    startsOn = "2026-12-31",
  ) =>
    command(
      "2A",
      "subscription.draft.create",
      "subscription-assignment-" + key,
      {
        input: { personId, planId: plan.id, planRevision: revision, startsOn },
      },
    );
  equal((await assign("foreign-customer", 1, "15B")).status, 403);
  equal((await assign("nonexistent-date", 1, "15A", "2026-02-29")).status, 422);
  const before = await assign("first", 1);
  equal(before.status, 200);
  const old = (await before.json()) as {
    id: string;
    state: string;
    planVersionId: string;
    terms: object;
  };
  equal(old.state, "draft");
  equal(old.planVersionId, plan.versionId);
  deepStrictEqual(old.terms, initial);

  const revised = {
    ...initial,
    price: { ...price, minorUnits: "120000" },
    duration: { unit: "month", count: 3 },
  };
  const changes = await Promise.all(
    ["a", "b"].map((key) =>
      command(
        "2A",
        "subscription.plan.revise",
        "subscription-revision-" + key,
        {
          resourceId: plan.id,
          expectedVersion: 1,
          input: revised,
        },
      ),
    ),
  );
  deepStrictEqual(changes.map(({ status }) => status).sort(), [200, 412]);
  const oldRead = await query(old.id);
  deepStrictEqual(await oldRead.json(), old);
  deepStrictEqual(await (await assign("first", 1)).json(), old);
  equal((await assign("outdated", 1)).status, 412);
  const newDraft = await assign("new-revision", 2);
  equal(newDraft.status, 200);
  const latest = (await newDraft.json()) as typeof old;
  notEqual(latest.planVersionId, old.planVersionId);
  deepStrictEqual(latest.terms, revised);
  const current = (await (
    await query("plans/" + plan.id)
  ).json()) as typeof plan;
  equal(current.revision, 2);
  deepStrictEqual(current.price, revised.price);
  deepStrictEqual(
    await (await query("plans/" + plan.id + "?revision=1")).json(),
    plan,
  );
  equal((await query(old.id, foreign, "2B")).status, 403);
  deepStrictEqual(await count(), {
    plans: 1,
    versions: 2,
    drafts: 2,
    audits: 2,
  });
});
