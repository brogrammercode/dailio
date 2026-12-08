import type { PGlite } from "@electric-sql/pglite";
import { seedRecordRuntime } from "./record-fixture.js";

export async function seedPublicationRuntime(db: PGlite) {
  await seedRecordRuntime(db);
  await db.exec(`
      ALTER TABLE op.module_revisions ADD COLUMN restored_from integer;
      ALTER TABLE op.module_publications ADD COLUMN published_by text;
      ALTER TABLE op.module_publications ADD COLUMN effect_id text UNIQUE;
      GRANT INSERT ON op.module_publications TO fixture_directory;
      GRANT UPDATE (revision) ON op.module_activations TO fixture_directory;
      CREATE TABLE op.preview_scenarios(id text,business_id text,module_id text,revision integer,record_type_id text,
        actor_id text,scenario jsonb,simulated_at timestamptz,expected text,outcome text,effect_id text,passed boolean,
        simulated_effects jsonb,scenario_label text,created_at timestamptz DEFAULT clock_timestamp());
      CREATE TABLE op.workflow_definition_versions(id text,business_id text,published_at timestamptz,superseded_at timestamptz);
      CREATE TABLE op.workflow_field_dependencies(business_id text,workflow_version_id text,module_id text,field_id text);
      CREATE TABLE op.workflow_runs(id text,business_id text,workflow_version_id text,finished_at timestamptz);
      CREATE TABLE op.module_ongoing_work(business_id text,module_id text,revision integer,work_id text,kind text,finished_at timestamptz,
        PRIMARY KEY(business_id,module_id,work_id));
      GRANT INSERT ON op.preview_scenarios,op.module_ongoing_work TO fixture_directory;
      GRANT UPDATE (finished_at) ON op.module_ongoing_work TO fixture_directory;
  `);
  for (const table of [
    "preview_scenarios",
    "workflow_definition_versions",
    "workflow_field_dependencies",
    "workflow_runs",
    "module_ongoing_work",
  ]) {
    await db.exec(`GRANT SELECT ON op.${table} TO fixture_directory;
        ALTER TABLE op.${table} ENABLE ROW LEVEL SECURITY;
        ALTER TABLE op.${table} FORCE ROW LEVEL SECURITY;
        CREATE POLICY fixture_scope ON op.${table} TO fixture_directory
          USING (business_id=current_setting('dailio.business_id',true))
          WITH CHECK (business_id=current_setting('dailio.business_id',true));`);
  }
}
