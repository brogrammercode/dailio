import { deepStrictEqual, equal, rejects } from "node:assert/strict";
import { test } from "node:test";
import { configurationCommands } from "../configuration/command-catalogue.js";
import { configurationFixture } from "../configuration/definition-fixture.js";
import { withVerifiedBusinessContext } from "../platform/business-transaction.js";
import { openWorkflowTask } from "./tasks.js";

test("tasks serialize claims, verify delegation and preserve quorum outcomes and deadlines", async (t) => {
  const { pool, command } = await configurationFixture(
    t,
    configurationCommands,
    async (db) => {
      await db.exec(`
      CREATE TABLE op.workflow_runs(id text PRIMARY KEY,business_id text,starting_user_id text,finished_at timestamptz);
      INSERT INTO op.workflow_runs VALUES ('13A','2A','1A',NULL);
      ALTER TABLE op.workflow_runs ENABLE ROW LEVEL SECURITY;
      ALTER TABLE op.workflow_runs FORCE ROW LEVEL SECURITY;
      GRANT SELECT ON op.workflow_runs TO fixture_directory;
      GRANT UPDATE (finished_at) ON op.workflow_runs TO fixture_directory;
      CREATE POLICY fixture_scope ON op.workflow_runs TO fixture_directory USING (business_id=current_setting('dailio.business_id',true));
      INSERT INTO op.business_people (id,business_id,name,user_id) VALUES ('3C','2A','Reviewer','1D');
      INSERT INTO op.person_capacities VALUES ('3D','2A','3C','staff',true);
      INSERT INTO op.staff_role_assignments VALUES ('2A','3C','4A',NULL);
      INSERT INTO op.staff_role_permissions VALUES
       ('2A','4A','workflow.tasks.claim','workflow-task',''),('2A','4A','workflow.tasks.complete','workflow-task',''),
       ('2A','4A','workflow.tasks.delegate','workflow-task',''),('2A','4A','workflow.tasks.accept-delegation','workflow-task',''),
       ('2A','4A','workflow.approvals.vote','workflow-task','');
CREATE TABLE op.workflow_tasks (
  id text PRIMARY KEY,
  business_id text NOT NULL,
  run_id text NOT NULL,
  task_key text NOT NULL,
  open_digest text NOT NULL CHECK (open_digest ~ '^[0-9a-f]{64}$'),
  initiator_id text NOT NULL,
  exclude_initiator boolean NOT NULL,
  mode text NOT NULL CHECK (mode IN ('work','any','all','threshold')),
  required_votes integer,
  deadline_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'open',
  claimant_id text,
  version integer NOT NULL DEFAULT 1 CHECK (version>0),
  CHECK ((mode='threshold')=(required_votes IS NOT NULL) AND (required_votes IS NULL OR required_votes>0)),
  CHECK ((mode='work' AND status IN ('open','claimed','completed')) OR (mode<>'work' AND status IN ('open','approved','rejected'))),
  CHECK ((status IN ('claimed','completed'))=(claimant_id IS NOT NULL)),
  UNIQUE (business_id,id),
  UNIQUE (business_id,run_id,task_key)
);
CREATE TABLE op.workflow_task_eligible (
  business_id text NOT NULL,
  task_id text NOT NULL,
  user_id text NOT NULL,
  PRIMARY KEY (business_id,task_id,user_id),
  FOREIGN KEY (business_id,task_id) REFERENCES op.workflow_tasks(business_id,id)
);
CREATE TABLE op.workflow_task_delegations (
  id text PRIMARY KEY,
  business_id text NOT NULL,
  task_id text NOT NULL,
  proposed_by text NOT NULL,
  recipient_id text NOT NULL,
  offered_version integer NOT NULL CHECK (offered_version>0),
  accepted_at timestamptz,
  CHECK (proposed_by<>recipient_id),
  FOREIGN KEY (business_id,task_id,proposed_by) REFERENCES op.workflow_task_eligible(business_id,task_id,user_id),
  FOREIGN KEY (business_id,task_id,recipient_id) REFERENCES op.workflow_task_eligible(business_id,task_id,user_id)
);
CREATE UNIQUE INDEX op_work_task_open_delegation ON op.workflow_task_delegations(business_id,task_id) WHERE accepted_at IS NULL;
CREATE TABLE op.workflow_task_votes (
  business_id text NOT NULL,
  task_id text NOT NULL,
  voter_id text NOT NULL,
  decision text NOT NULL CHECK (decision IN ('approve','reject')),
  cast_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (business_id,task_id,voter_id),
  FOREIGN KEY (business_id,task_id,voter_id) REFERENCES op.workflow_task_eligible(business_id,task_id,user_id)
);
CREATE TABLE op.workflow_task_history (
  id text PRIMARY KEY,
  business_id text NOT NULL,
  task_id text NOT NULL,
  actor_id text NOT NULL,
  action text NOT NULL CHECK (action IN ('claim','complete','delegate','accept-delegation','vote')),
  task_version integer NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY (business_id,task_id) REFERENCES op.workflow_tasks(business_id,id),
  FOREIGN KEY (business_id,actor_id,id) REFERENCES op.directory_commands(business_id,actor_id,id)
    DEFERRABLE INITIALLY DEFERRED,
  UNIQUE (business_id,task_id,task_version)
);
DO $task_policies$
DECLARE table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY['workflow_tasks','workflow_task_eligible','workflow_task_delegations',
    'workflow_task_votes','workflow_task_history']
  LOOP
    EXECUTE format('ALTER TABLE op.%I ENABLE ROW LEVEL SECURITY',table_name);
    EXECUTE format('ALTER TABLE op.%I FORCE ROW LEVEL SECURITY',table_name);
    EXECUTE format('CREATE POLICY task_business_scope ON op.%I TO fixture_directory
      USING (business_id=nullif(current_setting(''dailio.business_id'',true),''''))
      WITH CHECK (business_id=nullif(current_setting(''dailio.business_id'',true),''''))',table_name);
  END LOOP;
END
$task_policies$;
GRANT SELECT, INSERT ON op.workflow_tasks,op.workflow_task_eligible,op.workflow_task_delegations,op.workflow_task_votes TO fixture_directory;
GRANT INSERT ON op.workflow_task_history TO fixture_directory;
GRANT UPDATE (status,claimant_id,version) ON op.workflow_tasks TO fixture_directory;
GRANT UPDATE (accepted_at) ON op.workflow_task_delegations TO fixture_directory;

      GRANT SELECT ON op.workflow_task_history TO fixture_directory;
      GRANT UPDATE (deadline_at) ON op.workflow_tasks TO fixture_directory;
    `);
    },
  );
  const context = {
    businessId: "2A",
    actorId: "1C",
    caller: "workflow" as const,
  };
  const base = {
    runId: "13A",
    deadline: new Date(Date.now() + 600_000),
    eligible: ["1A", "1C", "1D"],
  };
  const open = (
    taskKey: string,
    mode: "work" | "any" | "all" | "threshold",
    excludeInitiator: boolean,
    requiredVotes?: number,
  ) =>
    withVerifiedBusinessContext(pool, context, (tx) =>
      openWorkflowTask(tx, {
        ...base,
        taskKey,
        mode,
        excludeInitiator,
        ...(requiredVotes === undefined ? {} : { requiredVotes }),
      }),
    );
  const task = await open("prepare", "work", true);
  deepStrictEqual(await open("prepare", "work", true), task);
  await rejects(open("prepare", "any", true), { code: "TASK_STATE_CONFLICT" });
  await rejects(
    withVerifiedBusinessContext(pool, { ...context, businessId: "2B" }, (tx) =>
      openWorkflowTask(tx, {
        ...base,
        taskKey: "cross-scope",
        mode: "work",
        excludeInitiator: false,
      }),
    ),
    { code: "FORBIDDEN" },
  );

  type Actor = "owner" | "staff" | "secondStaff";
  const invoke = (
    name: string,
    resourceId: string,
    version: number,
    key: string,
    actor: Actor,
    input: object = {},
  ) =>
    command(
      "2A",
      "workflow.task." + name,
      "protected-task-" + key,
      { resourceId, expectedVersion: version, input },
      actor,
    );
  equal((await invoke("claim", task.id, 1, "initiator", "owner")).status, 403);
  const [first, second] = await Promise.all([
    invoke("claim", task.id, 1, "race-first", "staff"),
    invoke("claim", task.id, 1, "race-second", "secondStaff"),
  ]);
  deepStrictEqual([first.status, second.status].sort(), [200, 412]);
  const holder: Actor = first.status === 200 ? "staff" : "secondStaff";
  const recipient: Actor = holder === "staff" ? "secondStaff" : "staff";
  const recipientId = recipient === "staff" ? "1C" : "1D";
  equal(
    (
      await invoke("delegate", task.id, 2, "self-bypass", holder, {
        recipientId: "1A",
      })
    ).status,
    403,
  );
  const offered = await invoke("delegate", task.id, 2, "offer", holder, {
    recipientId,
  });
  equal(offered.status, 200);
  const { delegationId } = (await offered.json()) as { delegationId: string };
  equal(
    (
      await invoke("accept-delegation", task.id, 3, "wrong-recipient", holder, {
        delegationId,
      })
    ).status,
    403,
  );
  equal(
    (await invoke("complete", task.id, 3, "before-transfer", recipient)).status,
    409,
  );
  equal(
    (
      await invoke("accept-delegation", task.id, 3, "accept", recipient, {
        delegationId,
      })
    ).status,
    200,
  );
  equal(
    (await invoke("complete", task.id, 4, "previous-holder", holder)).status,
    409,
  );
  equal(
    (await invoke("complete", task.id, 4, "new-holder", recipient)).status,
    200,
  );

  const vote = (
    id: string,
    version: number,
    key: string,
    actor: Actor,
    decision: "approve" | "reject",
  ) => invoke("vote", id, version, key, actor, { decision });
  const each = await open("all", "all", true);
  equal(
    (await vote(each.id, 1, "self-approval", "owner", "approve")).status,
    403,
  );
  const opinion = await vote(each.id, 1, "all-first", "staff", "approve");
  const result = await opinion.json();
  deepStrictEqual(result, { id: each.id, version: 2, status: "open" });
  deepStrictEqual(
    await (await vote(each.id, 1, "all-first", "staff", "approve")).json(),
    result,
  );
  equal(
    (await vote(each.id, 2, "duplicate-vote", "staff", "approve")).status,
    409,
  );
  deepStrictEqual(
    await (
      await vote(each.id, 2, "all-second", "secondStaff", "approve")
    ).json(),
    { id: each.id, version: 3, status: "approved" },
  );

  const any = await open("any", "any", true);
  equal(
    (
      (await (
        await vote(any.id, 1, "any-first", "staff", "approve")
      ).json()) as { status: string }
    ).status,
    "approved",
  );
  const threshold = await open("two", "threshold", false, 2);
  equal(
    (
      (await (
        await vote(threshold.id, 1, "two-first", "staff", "reject")
      ).json()) as { status: string }
    ).status,
    "open",
  );
  equal(
    (
      (await (
        await vote(threshold.id, 2, "two-second", "secondStaff", "reject")
      ).json()) as { status: string }
    ).status,
    "rejected",
  );
  const expired = await open("deadline", "work", true);
  await withVerifiedBusinessContext(pool, context, async (tx) => {
    await tx.query(
      "UPDATE op.workflow_tasks SET deadline_at=clock_timestamp()-interval '1 second' WHERE id=$1",
      [expired.id],
    );
    equal(
      (
        await tx.query(
          "SELECT id FROM op.workflow_task_history WHERE task_id=$1",
          [task.id],
        )
      ).rowCount,
      4,
    );
  });
  const denied = await invoke(
    "claim",
    expired.id,
    1,
    "after-deadline",
    "staff",
  );
  equal(
    ((await denied.json()) as { code: string }).code,
    "TASK_DEADLINE_PASSED",
  );
});
