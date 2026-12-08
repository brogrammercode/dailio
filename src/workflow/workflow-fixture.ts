import type { PGlite } from "@electric-sql/pglite";
import type { TestContext } from "node:test";
import { directoryFixture } from "../business/directory-fixture.js";
import type { ReadOnlyQueries } from "../business/business-authority-resolver.js";

export function workflowFixture(
  t: TestContext,
  extend?: (db: PGlite) => Promise<void>,
) {
  return directoryFixture(t, async (db) => {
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
      ALTER TABLE op.workflow_definition_versions ADD COLUMN graph_draft_id text;
      CREATE TABLE op.workflow_graph_progress(business_id text,run_id text,definition jsonb,state jsonb,jobs jsonb,bindings jsonb,
        PRIMARY KEY (business_id,run_id));
      CREATE TABLE op.workflow_graph_drafts(id text PRIMARY KEY,business_id text,definition jsonb,
        module_id text DEFAULT '6A',module_revision integer DEFAULT 1);
      CREATE TABLE op.module_activations(business_id text,module_id text,revision integer,disabled_at timestamptz);
      INSERT INTO op.module_activations VALUES ('2A','6A',1,NULL);
      CREATE TABLE op.module_relationships(business_id text,module_id text,target_type_id text,field_id text);
      CREATE TABLE op.custom_record_types(business_id text,id text,module_id text);
      CREATE TABLE op.module_revisions(business_id text,module_id text,revision integer,fields jsonb);
      CREATE TABLE op.business_entitlements(business_id text,capability text,starts_at timestamptz,ends_at timestamptz,revoked_at timestamptz);
      INSERT INTO op.business_entitlements VALUES ('2A','custom-records',clock_timestamp(),NULL,NULL);
      CREATE TABLE op.module_activation_providers(business_id text,module_id text,provider_key text);
      CREATE TABLE op.business_provider_readiness(business_id text,provider_key text,verified_at timestamptz,revoked_at timestamptz);
      CREATE TABLE op.workflow_graph_decisions(business_id text,run_id text,node_key text,step_id text,outcome text,
        PRIMARY KEY(business_id,run_id,node_key));
      CREATE TABLE op.workflow_definition_steps (business_id text,version_id text,step_key text,parent_step_key text,command_id text,field_names text[]);
      INSERT INTO op.workflow_definition_steps VALUES
        ('2A','5A','root',NULL,'record.edit@1',ARRAY['status']),('2A','5A','child','root','record.edit@1',ARRAY['status']);
      CREATE TABLE op.workflow_runs(
        id text PRIMARY KEY,business_id text,workflow_version_id text,starting_user_id text,
        start_key_digest text,start_input_digest text,finished_at timestamptz,UNIQUE(business_id,starting_user_id,start_key_digest)
      );
      CREATE TABLE op.workflow_tasks (business_id text,run_id text,status text);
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
      GRANT INSERT ON op.workflow_graph_progress,op.workflow_graph_decisions TO fixture_directory;
      GRANT UPDATE (disabled_at) ON op.module_activations TO fixture_directory;
      GRANT UPDATE ON op.workflow_run_steps,op.workflow_jobs,op.workflow_graph_progress,op.workflow_runs TO fixture_directory;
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
      "workflow_tasks",
      "workflow_run_steps",
      "workflow_graph_progress",
      "workflow_graph_drafts",
      "module_activations",
      "module_relationships",
      "custom_record_types",
      "module_revisions",
      "business_entitlements",
      "module_activation_providers",
      "business_provider_readiness",
      "workflow_graph_decisions",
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
    await extend?.(db);
  });
}

export async function loadFixtureWorkflowRecord(
  sql: ReadOnlyQueries,
  businessId: string,
  resourceId: string,
) {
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
}
