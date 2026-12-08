import { deepStrictEqual, equal } from "node:assert/strict";
import { test } from "node:test";
import { configurationCommands } from "./command-catalogue.js";
import { configurationFixture } from "./definition-fixture.js";
import { seedRecordRuntime } from "./record-fixture.js";

test("workspace isolates private drafts, revalidates inbox actions and keeps partial reads useful", async (t) => {
  let outage: () => Promise<unknown>;
  const { workspace, command } = await configurationFixture(
    t,
    configurationCommands,
    async (db) => {
      await seedRecordRuntime(db);
      await db.exec(`
      ALTER TABLE op.businesses ADD COLUMN name text DEFAULT 'Training';
      CREATE TABLE op.operator_record_drafts(id text PRIMARY KEY,business_id text,actor_id text,record_type_id text,
        definition_revision int,module_id text,version int DEFAULT 1,draft_values jsonb,saved_at timestamptz DEFAULT clock_timestamp());
      CREATE TABLE op.workflow_tasks (id text,business_id text,mode text,status text,version int,claimant_id text,
        initiator_id text,exclude_initiator bool,required_votes int,deadline_at timestamptz);
      INSERT INTO op.workflow_tasks VALUES ('21A','2A','work','open',1,NULL,'1A',true,NULL,clock_timestamp()+interval '1 day'),
        ('21B','2A','work','open',1,NULL,'1A',false,NULL,clock_timestamp()+interval '1 day'),
        ('21C','2B','work','open',1,NULL,'1B',false,NULL,clock_timestamp()+interval '1 day');
      CREATE TABLE op.workflow_task_eligible(business_id text,task_id text,user_id text);
      INSERT INTO op.workflow_task_eligible VALUES ('2A','21A','1C'),('2A','21B','1A'),('2B','21C','1C');
      CREATE TABLE op.workflow_task_votes(business_id text,task_id text,voter_id text,decision text);
      CREATE TABLE op.workflow_task_history(id text,business_id text,task_id text,actor_id text,action text,task_version int);
      INSERT INTO op.staff_role_permissions VALUES
        ('2A','4A','custom.records.draft.save','custom-record-type',''),('2A','4A','custom.records.draft.save','custom-record-type','7A'),
        ('2A','4A','workflow.tasks.claim','workflow-task',''),('2A','4A','workflow.tasks.complete','workflow-task','');
      GRANT SELECT ON op.workflow_tasks,op.workflow_task_eligible,op.workflow_task_votes,op.operator_record_drafts TO fixture_directory;
      GRANT INSERT,UPDATE ON op.operator_record_drafts TO fixture_directory;
      GRANT UPDATE ON op.workflow_tasks TO fixture_directory;
      GRANT INSERT ON op.workflow_task_history TO fixture_directory;
    `);
      for (const table of [
        "operator_record_drafts",
        "workflow_tasks",
        "workflow_task_eligible",
        "workflow_task_votes",
        "workflow_task_history",
      ]) {
        const actor =
          table === "operator_record_drafts"
            ? " AND actor_id=current_setting('dailio.actor_id',true)"
            : "";
        await db.exec(`ALTER TABLE op.${table} ENABLE ROW LEVEL SECURITY; ALTER TABLE op.${table} FORCE ROW LEVEL SECURITY;
        CREATE POLICY fixture_scope ON op.${table} TO fixture_directory USING
          (business_id=current_setting('dailio.business_id',true)${actor})
        WITH CHECK (business_id=current_setting('dailio.business_id',true)${actor});`);
      }
      outage = () =>
        db.exec(
          "RESET ROLE; ALTER TABLE op.workflow_tasks RENAME TO fixture_delayed_tasks; SET ROLE fixture_directory;",
        );
    },
  );
  equal((await workspace("2B", "", "staff")).status, 403);
  const initial = (await (await workspace("2A", "", "staff")).json()) as {
    inbox: {
      items: { id: string; commandId: string; expectedVersion: number }[];
    };
  };
  equal(initial.inbox.items.length, 1);
  const task = initial.inbox.items[0]!;
  equal(task.id, "21A");
  equal(task.commandId, "workflow.task.claim@1");
  const claimed = await command(
    "2A",
    "workflow.task.claim",
    "workspace-claim-task",
    { resourceId: task.id, expectedVersion: task.expectedVersion, input: {} },
    "staff",
  );
  equal(claimed.status, 200);
  equal(
    (
      await command(
        "2A",
        "workflow.task.claim",
        "workspace-stale-action",
        {
          resourceId: task.id,
          expectedVersion: task.expectedVersion,
          input: {},
        },
        "staff",
      )
    ).status,
    412,
  );
  const refreshed = (await (
    await workspace("2A", "", "staff")
  ).json()) as typeof initial;
  equal(refreshed.inbox.items[0]?.commandId, "workflow.task.complete@1");

  const first = {
    resourceId: "10A",
    expectedVersion: 1,
    input: { values: { "7A": "Private text" } },
  };
  const saved = await command(
    "2A",
    "custom-record.draft.save",
    "workspace-private-draft-1",
    first,
    "staff",
  );
  equal(saved.status, 200);
  const outcome = (await saved.json()) as { id: string; version: number };
  deepStrictEqual(
    await (
      await command(
        "2A",
        "custom-record.draft.save",
        "workspace-private-draft-1",
        first,
        "staff",
      )
    ).json(),
    outcome,
  );
  equal(
    (await workspace("2A", "/record-types/10A?draft=" + outcome.id, "owner"))
      .status,
    403,
  );
  const form = (await (
    await workspace("2A", "/record-types/10A?draft=" + outcome.id, "staff")
  ).json()) as { fields: { id: string }[]; values: object };
  deepStrictEqual(
    form.fields.map(({ id }) => id),
    ["7A"],
  );
  deepStrictEqual(form.values, { "7A": "Private text" });
  const changed = {
    ...first,
    input: {
      draftId: outcome.id,
      draftVersion: 1,
      values: { "7A": "Updated" },
    },
  };
  equal(
    (
      await command(
        "2A",
        "custom-record.draft.save",
        "workspace-private-draft-2",
        changed,
        "staff",
      )
    ).status,
    200,
  );
  equal(
    (
      await command(
        "2A",
        "custom-record.draft.save",
        "workspace-private-draft-3",
        changed,
        "staff",
      )
    ).status,
    412,
  );
  const clear = {
    ...first,
    input: {
      draftId: outcome.id,
      draftVersion: 2,
      values: {},
      clearedFields: ["7A"],
    },
  };
  equal(
    (
      await command(
        "2A",
        "custom-record.draft.save",
        "workspace-private-draft-4",
        {
          ...clear,
          input: { ...clear.input, clearedFields: ["7B"] },
        },
        "staff",
      )
    ).status,
    403,
  );
  equal(
    (
      await command(
        "2A",
        "custom-record.draft.save",
        "workspace-private-draft-5",
        clear,
        "staff",
      )
    ).status,
    200,
  );
  const clearedForm = (await (
    await workspace("2A", "/record-types/10A?draft=" + outcome.id, "staff")
  ).json()) as typeof form;
  deepStrictEqual(clearedForm.values, {});
  await outage!();
  const partial = (await (await workspace("2A", "", "staff")).json()) as {
    drafts: { state: string; items: unknown[] };
    inbox: { state: string };
  };
  equal(partial.inbox.state, "unavailable");
  equal(partial.drafts.state, "ready");
  equal(partial.drafts.items.length, 1);
});
