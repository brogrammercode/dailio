import { deepStrictEqual, equal } from "node:assert/strict";
import { test } from "node:test";
import { withVerifiedBusinessContext } from "../platform/business-transaction.js";
import { configurationCommands } from "./command-catalogue.js";
import { configurationFixture } from "./definition-fixture.js";
import { seedRecordRuntime } from "./record-fixture.js";

test("synthetic editor preview writes only scoped evidence and replays the same committed outcome", async (t) => {
  const { pool, command } = await configurationFixture(
    t,
    configurationCommands,
    async (db) => {
      await seedRecordRuntime(db);
      await db.exec(`
CREATE TABLE op.preview_scenarios (
  id text PRIMARY KEY,
  business_id text NOT NULL,
  module_id text NOT NULL,
  revision integer NOT NULL,
  record_type_id text NOT NULL,
  actor_id text NOT NULL ,
  scenario jsonb NOT NULL CHECK (jsonb_typeof(scenario)='object'),
  scenario_label text NOT NULL,
  simulated_at timestamptz NOT NULL,
  expected text NOT NULL CHECK (expected IN ('accepted','denied','invalid')),
  outcome text NOT NULL CHECK (outcome IN ('accepted','denied','invalid')),
  passed boolean NOT NULL,
  simulated_effects jsonb NOT NULL CHECK (jsonb_typeof(simulated_effects)='array'),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  effect_id text NOT NULL UNIQUE,
  FOREIGN KEY (business_id,module_id,revision) REFERENCES op.module_revisions(business_id,module_id,revision),
  FOREIGN KEY (business_id,module_id,record_type_id) REFERENCES op.custom_record_types(business_id,module_id,id),
  FOREIGN KEY (business_id,actor_id,effect_id) REFERENCES op.directory_commands(business_id,actor_id,id)
    DEFERRABLE INITIALLY DEFERRED
);
CREATE INDEX op_preview_scenario_revision ON op.preview_scenarios (business_id,module_id,revision,created_at,id);
ALTER TABLE op.preview_scenarios ENABLE ROW LEVEL SECURITY;
ALTER TABLE op.preview_scenarios FORCE ROW LEVEL SECURITY;
CREATE POLICY preview_scenarios_scope ON op.preview_scenarios FOR INSERT TO fixture_directory
  WITH CHECK (business_id = nullif(current_setting('dailio.business_id', true), '')
              AND actor_id = nullif(current_setting('dailio.actor_id', true), ''));
GRANT INSERT ON op.preview_scenarios TO fixture_directory;

      GRANT SELECT ON op.preview_scenarios, op.directory_event_outbox TO fixture_directory;
      CREATE POLICY preview_fixture_select ON op.preview_scenarios FOR SELECT TO fixture_directory
        USING (business_id=nullif(current_setting('dailio.business_id',true),''));
    `);
    },
  );

  const name = "configuration.preview.run";
  const key = "fixture-preview-request";
  const scenario = {
    synthetic: true,
    label: "Training example",
    recordTypeId: "10A",
    persona: "editor",
    expected: "accepted",
    simulatedAt: "2026-11-01T18:00:00Z",
    values: { "7A": "Example" },
  };
  const scoped = (input: object, suffix: string) =>
    command("2A", name, key + suffix, {
      resourceId: "6A",
      expectedVersion: 1,
      input,
    });
  equal(
    (
      await command(
        "2A",
        name,
        key,
        { resourceId: "6A", expectedVersion: 1, input: scenario },
        null,
      )
    ).status,
    401,
  );
  equal(
    (
      await command(
        "2A",
        name,
        key,
        { resourceId: "6A", expectedVersion: 1, input: scenario },
        "staff",
      )
    ).status,
    403,
  );
  equal(
    (await scoped({ ...scenario, recordTypeId: "10B" }, "-foreign")).status,
    403,
  );
  equal((await scoped({ ...scenario, synthetic: false }, "-live")).status, 422);
  equal(
    (
      await scoped(
        { ...scenario, simulatedAt: "2026-02-29T18:00:00Z" },
        "-bad-clock",
      )
    ).status,
    422,
  );
  equal(
    (
      await command("2A", name, key, {
        resourceId: "6A",
        expectedVersion: 2,
        input: scenario,
      })
    ).status,
    412,
  );

  const accepted = await scoped(scenario, "-ok");
  equal(accepted.status, 200);
  const original = (await accepted.json()) as {
    id: string;
    outcome: string;
    passed: boolean;
    simulatedAt: string;
  };
  equal(original.outcome, "accepted");
  equal(original.passed, true);
  equal(original.simulatedAt, scenario.simulatedAt);
  deepStrictEqual(await (await scoped(scenario, "-ok")).json(), original);
  equal(
    (await scoped({ ...scenario, values: { "7A": "Another example" } }, "-ok"))
      .status,
    409,
  );
  const invalid = (await (
    await scoped({ ...scenario, values: {}, expected: "invalid" }, "-invalid")
  ).json()) as { outcome: string; passed: boolean };
  deepStrictEqual(
    { outcome: invalid.outcome, passed: invalid.passed },
    { outcome: "invalid", passed: true },
  );
  const denied = (await (
    await scoped({ ...scenario, persona: "no-access" }, "-denied")
  ).json()) as { outcome: string; passed: boolean };
  deepStrictEqual(
    { outcome: denied.outcome, passed: denied.passed },
    { outcome: "denied", passed: false },
  );

  const schedule = {
    provider: "notification",
    dueAt: "2026-11-01T19:00:00Z",
    response: "failed",
    expected: "pending",
  };
  const uncertain = {
    provider: "payment",
    dueAt: "2026-11-01T18:00:00Z",
    response: "uncertain",
    expected: "uncertain",
  };
  const simulated = await scoped(
    { ...scenario, effects: [schedule, uncertain] },
    "-providers",
  );
  equal(simulated.status, 200);
  const observed = (await simulated.json()) as {
    passed: boolean;
    effects: unknown[];
  };
  equal(observed.passed, true);
  deepStrictEqual(observed.effects, [
    { provider: "notification", outcome: "pending", passed: true },
    { provider: "payment", outcome: "uncertain", passed: true },
  ]);
  const later = await scoped(
    { ...scenario, simulatedAt: "2026-11-01T19:00:00Z", effects: [schedule] },
    "-later",
  );
  const afterDue = (await later.json()) as {
    passed: boolean;
    effects: unknown[];
  };
  equal(afterDue.passed, false);
  deepStrictEqual(afterDue.effects, [
    { provider: "notification", outcome: "failed", passed: false },
  ]);

  await withVerifiedBusinessContext(
    pool,
    { businessId: "2A", actorId: "1A", caller: "operator" },
    async (tx) => {
      equal(
        (
          await tx.query(
            "SELECT id FROM op.preview_scenarios WHERE business_id=$1",
            ["2A"],
          )
        ).rowCount,
        5,
      );
      equal(
        (
          await tx.query(
            "SELECT id FROM op.custom_records WHERE business_id=$1",
            ["2A"],
          )
        ).rowCount,
        0,
      );
      equal(
        (
          await tx.query(
            "SELECT id FROM op.directory_event_outbox WHERE business_id=$1",
            ["2A"],
          )
        ).rowCount,
        0,
      );
    },
  );
});
