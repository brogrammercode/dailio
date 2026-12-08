import { deepStrictEqual, equal, ok, rejects } from "node:assert/strict";
import { test } from "node:test";
import {
  actor,
  businessA as a,
  businessB as b,
  directoryFixture,
} from "../business/directory-fixture.js";
import type { ReadOnlyQueries } from "../business/business-authority-resolver.js";
import {
  CommandFailure,
  objectInput,
  ProtectedCommands,
} from "../platform/protected-commands.js";
import { BusinessAccessDenied } from "../platform/business-access.js";
import { WorkQueue, queuePermissions } from "./work-queue.js";
import {
  WorkflowAuthority,
  WorkflowAuthorityDenied,
  WorkflowStartConflict,
} from "./workflow-authority.js";

test("only declared, pinned workflow scopes survive starter revocation, with live claim and record checks", async (t) => {
  const pool = await directoryFixture(t, async (db) => {
    await db.exec(`
      CREATE TABLE op.businesses (id text PRIMARY KEY, timezone text, status text);
      INSERT INTO op.businesses VALUES ('2A','Asia/Kolkata','active'),('2B','Asia/Kolkata','active');
      CREATE TABLE op.business_owners (business_id text, user_id text, revoked_at timestamptz);
      CREATE TABLE op.staff_roles (id text PRIMARY KEY,business_id text,archived_at timestamptz);
      INSERT INTO op.staff_roles VALUES ('4A','2A',NULL);
      CREATE TABLE op.staff_role_assignments (business_id text,person_id text,role_id text,revoked_at timestamptz);
      INSERT INTO op.staff_role_assignments VALUES ('2A','3A','4A',NULL);
      CREATE TABLE op.team_role_assignments (business_id text,team_id text,role_id text,revoked_at timestamptz);
      CREATE TABLE op.staff_role_permissions (business_id text,role_id text,permission text,resource_kind text,field_name text);
      INSERT INTO op.staff_role_permissions VALUES
        ('2A','4A','workflow.runs.start','workflow',''),
        ('2A','4A','records.edit','record',''),('2A','4A','records.edit','record','status');
      CREATE TABLE op.authorization_versions (id text,business_id text,published_at timestamptz,superseded_at timestamptz);
      INSERT INTO op.authorization_versions VALUES ('8A','2A',clock_timestamp(),NULL);
      CREATE TABLE op.authorization_rules (business_id text,version_id text,permission text,resource_kind text,field_name text,effect text,condition jsonb);
      INSERT INTO op.business_people (id,business_id,name,user_id) VALUES ('3A','2A','Starter','1A');
      INSERT INTO op.person_capacities VALUES ('7A','2A','3A','staff',true);
      CREATE TABLE op.fixture_records (id text,business_id text,status text,version int NOT NULL DEFAULT 1);
      INSERT INTO op.fixture_records (id,business_id,status) VALUES ('9A','2A','open'),('9B','2A','open'),('9C','2B','open');
      CREATE TABLE op.fixture_effects(id text PRIMARY KEY,business_id text,resource_id text);
      CREATE TABLE op.workflow_definition_versions (id text,business_id text,published_at timestamptz,superseded_at timestamptz);
      INSERT INTO op.workflow_definition_versions VALUES ('5A','2A',clock_timestamp(),NULL),('5B','2A',NULL,NULL);
      CREATE TABLE op.workflow_definition_steps (business_id text,version_id text,step_key text,parent_step_key text,command_id text,field_names text[]);
      INSERT INTO op.workflow_definition_steps VALUES
        ('2A','5A','root',NULL,'record.edit@1',ARRAY['status']),('2A','5A','child','root','record.edit@1',ARRAY['status']);
      CREATE TABLE op.workflow_runs(
        id text PRIMARY KEY,business_id text,workflow_version_id text,starting_user_id text,
        start_key_digest text,start_input_digest text,finished_at timestamptz,UNIQUE(business_id,starting_user_id,start_key_digest)
      );
      CREATE TABLE op.workflow_run_steps(
        id text PRIMARY KEY,business_id text,run_id text,step_key text,parent_step_key text,command_id text,
        resource_id text,field_names text[],actor_basis jsonb,policy_version_id text,permission text,resource_kind text,completed_at timestamptz
      );
      CREATE TABLE op.workflow_jobs(
        id text PRIMARY KEY,business_id text,run_id text,occurrence_key text,status text DEFAULT 'queued',
        due_at timestamptz,attempt bigint DEFAULT 0,lease_until timestamptz,claimed_by text,last_completed_step_id text,
        UNIQUE(business_id,run_id,occurrence_key)
      );
      GRANT INSERT ON op.workflow_runs,op.workflow_run_steps,op.workflow_jobs,op.fixture_effects TO fixture_directory;
      GRANT UPDATE ON op.workflow_run_steps,op.workflow_jobs TO fixture_directory;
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
      "fixture_records",
      "fixture_effects",
      "workflow_definition_versions",
      "workflow_definition_steps",
      "workflow_runs",
      "workflow_run_steps",
      "workflow_jobs",
    ]) {
      const scope = table === "businesses" ? "id" : "business_id";
      await db.exec(`
        GRANT SELECT ON op.${table} TO fixture_directory;
        ALTER TABLE op.${table} ENABLE ROW LEVEL SECURITY;
        ALTER TABLE op.${table} FORCE ROW LEVEL SECURITY;
        CREATE POLICY fixture_scope ON op.${table} TO fixture_directory
           USING (${scope} = nullif(current_setting('dailio.business_id',true),''))
           WITH CHECK (${scope} = nullif(current_setting('dailio.business_id',true),''));
      `);
    }
  });
  const loadRecord = async (
    sql: ReadOnlyQueries,
    businessId: string,
    resourceId: string,
  ) => {
    const row = (
      await sql.query<{ id: string; status: string; version: number }>(
        "SELECT id,status,version FROM op.fixture_records WHERE business_id=$1 AND id=$2",
        [businessId, resourceId],
      )
    ).rows[0];
    return (
      row && {
        businessId,
        resourceId: row.id,
        status: row.status,
        version: row.version,
      }
    );
  };
  const workflows = new WorkflowAuthority(
    pool,
    pool,
    new Map([
      [
        "record.edit@1",
        {
          permission: "records.edit",
          resourceKind: "record",
          requiresRecord: true,
          allowedCallers: ["workflow"],
          loadRecord,
        },
      ],
    ]),
  );
  const principal = { userId: "1A", caller: "operator", active: true } as const;
  const input = {
    versionId: "5A",
    key: "root-workflow-scope-key",
    targets: { root: "9A", child: "9B" },
  } as const;
  const queue = new WorkQueue(pool, 300);
  const enqueue = actor("1A", a, [queuePermissions.enqueue]);
  const worker = actor("1B", a, [queuePermissions.claim], "workflow");
  const workerB = actor("1B", b, [queuePermissions.claim], "workflow");

  await rejects(
    workflows.start(principal, a, { ...input, versionId: "5B" }),
    WorkflowAuthorityDenied,
  );
  await rejects(
    workflows.start(principal, a, {
      ...input,
      targets: { root: "9C", child: "9B" },
    }),
    WorkflowAuthorityDenied,
  );
  const run = await workflows.start(principal, a, input);
  deepStrictEqual(await workflows.start(principal, a, input), run);
  await rejects(
    workflows.start(principal, a, {
      ...input,
      targets: { root: "9B", child: "9B" },
    }),
    WorkflowStartConflict,
  );
  await queue.enqueue(enqueue, a, {
    runId: run.runId,
    occurrenceKey: "test-workflow",
    dueAt: new Date("2000-01-01"),
  });
  const claim = await queue.claim(worker, a);
  ok(claim);
  await pool.query("RESET ROLE");
  await pool.query(
    "UPDATE op.staff_role_assignments SET revoked_at=clock_timestamp()",
  );
  await pool.query(
    "UPDATE op.workflow_definition_versions SET superseded_at=clock_timestamp() WHERE id='5A'",
  );
  await pool.query("SET ROLE fixture_directory");

  await rejects(
    workflows.start({ ...principal, active: false }, a, input),
    WorkflowAuthorityDenied,
  );
  await rejects(
    workflows.start(principal, a, { ...input, key: "revoked-start-authority" }),
    WorkflowAuthorityDenied,
  );
  const root = {
    stepKey: "root",
    commandId: "record.edit@1",
    resourceId: "9A",
    fields: ["status"],
  } as const;
  const child = { ...root, stepKey: "child", resourceId: "9B" } as const;
  const never = async () => {
    throw new Error("unexpected handler");
  };
  await rejects(
    workflows.continueStep(workerB, a, claim, root, never),
    BusinessAccessDenied,
  );
  await rejects(
    workflows.continueStep(worker, a, claim, child, never),
    WorkflowAuthorityDenied,
  );
  await rejects(
    workflows.continueStep(
      worker,
      a,
      claim,
      { ...root, stepKey: "extra" },
      never,
    ),
    WorkflowAuthorityDenied,
  );
  await rejects(
    workflows.continueStep(
      worker,
      a,
      claim,
      { ...root, fields: ["hidden"] },
      never,
    ),
    WorkflowAuthorityDenied,
  );
  await rejects(
    workflows.continueStep(
      worker,
      a,
      claim,
      { ...root, resourceId: "9B" },
      never,
    ),
    WorkflowAuthorityDenied,
  );
  await rejects(
    workflows.continueStep(worker, a, { ...claim, attempt: "99" }, root, never),
    WorkflowAuthorityDenied,
  );
  const completed = await workflows.continueStep(
    worker,
    a,
    claim,
    root,
    async (tx, scope) => {
      equal(scope.startingUserId, "1A");
      equal(scope.workflowVersionId, "5A");
      deepStrictEqual(scope.actorBasis.actorCapacities, ["staff"]);
      await tx.query("INSERT INTO op.fixture_effects VALUES ($1,$2,$3)", [
        scope.effectId,
        tx.businessId,
        "9A",
      ]);
    },
  );
  deepStrictEqual(completed, { status: "completed" });
  deepStrictEqual(await workflows.continueStep(worker, a, claim, root, never), {
    status: "already-completed",
  });

  await rejects(
    workflows.continueStep(worker, a, claim, child, async (tx, scope) => {
      await tx.query("INSERT INTO op.fixture_effects VALUES ($1,$2,$3)", [
        scope.effectId,
        tx.businessId,
        "9B",
      ]);
      throw new Error("synthetic failure");
    }),
    /synthetic failure/,
  );
  await pool.query("RESET ROLE");
  equal(
    (await pool.query("SELECT count(*)::int AS count FROM op.fixture_effects"))
      .rows[0]?.count,
    1,
  );
  await pool.query("DELETE FROM op.fixture_records WHERE id='9B'");
  await pool.query("SET ROLE fixture_directory");
  await rejects(
    workflows.continueStep(worker, a, claim, child, never),
    WorkflowAuthorityDenied,
  );

  await pool.query("RESET ROLE");
  await pool.query(
    "INSERT INTO op.fixture_records (id,business_id,status) VALUES ('9B','2A','open')",
  );
  await pool.query("SET ROLE fixture_directory");
  const commands = new ProtectedCommands(pool, [
    {
      id: "record.edit@1",
      permission: "records.edit",
      resourceKind: "record",
      requiresRecord: true,
      allowedCallers: ["workflow"],
      loadRecord,
      parse(raw) {
        const input = objectInput(raw);
        if (Object.keys(input).length !== 1 || input.status !== "done")
          throw new CommandFailure(422, "VALIDATION_FAILED");
        return { status: "done" };
      },
      async execute(tx, scope) {
        equal(scope.actingUserId, "1A");
        await tx.query("INSERT INTO op.fixture_effects VALUES ($1,$2,$3)", [
          scope.effectId,
          tx.businessId,
          scope.resourceId,
        ]);
        return { committed: true };
      },
    },
  ]);
  const commandBody = {
    resourceId: "9B",
    expectedVersion: 1,
    input: { status: "done" },
  };
  await rejects(
    workflows.continueStep(
      worker,
      a,
      claim,
      { ...child, commandId: "record.other@1" },
      never,
    ),
    WorkflowAuthorityDenied,
  );
  await rejects(
    commands.dispatchWorkflow(
      workflows,
      worker,
      a,
      claim,
      "child",
      child.commandId,
      { ...commandBody, expectedVersion: 2 },
    ),
    { status: 412, code: "VERSION_CONFLICT" },
  );
  deepStrictEqual(
    await commands.dispatchWorkflow(
      workflows,
      worker,
      a,
      claim,
      "child",
      child.commandId,
      commandBody,
    ),
    { status: "completed" },
  );
  deepStrictEqual(
    await commands.dispatchWorkflow(
      workflows,
      worker,
      a,
      claim,
      "child",
      child.commandId,
      commandBody,
    ),
    { status: "already-completed" },
  );
  await pool.query("RESET ROLE");
  equal(
    (await pool.query("SELECT count(*)::int AS count FROM op.fixture_effects"))
      .rows[0]?.count,
    2,
  );
});
