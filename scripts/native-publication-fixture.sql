-- Synthetic extension for the disposable native race database.
CREATE TABLE op.businesses(id text PRIMARY KEY,timezone text,status text);
INSERT INTO op.businesses VALUES ('2A','Asia/Kolkata','active');
INSERT INTO op.business_owners VALUES ('2A','1P',NULL);
CREATE TABLE op.business_people(id text,business_id text,user_id text,archived_at timestamptz,blocked_at timestamptz);
CREATE TABLE op.config_modules(id text,business_id text);
CREATE TABLE op.custom_record_types(id text,module_id text,business_id text);
INSERT INTO op.custom_record_types VALUES ('10A','6A','2A'),('10B','6B','2A');
CREATE TABLE op.module_fields(id text,module_id text,business_id text,kind text);
CREATE TABLE op.module_revisions(business_id text,module_id text,revision integer,created_by text,fields jsonb);
INSERT INTO op.module_revisions VALUES
  ('2A','6A',1,'1P','{}'),('2A','6A',2,'1P','{}'),('2A','6B',1,'1P','{}');
CREATE TABLE op.module_publications(business_id text,module_id text,revision integer,published_by text,effect_id text,
  PRIMARY KEY(business_id,module_id,revision));
INSERT INTO op.module_publications VALUES ('2A','6A',1,'1P',NULL),('2A','6B',1,'1P',NULL);
CREATE TABLE op.module_relationships(business_id text,module_id text,target_type_id text,field_id text);
CREATE TABLE op.module_activations(business_id text,module_id text,revision integer,disabled_at timestamptz);
INSERT INTO op.module_activations VALUES ('2A','6A',1,NULL),('2A','6B',1,NULL);
CREATE TABLE op.module_ongoing_work(business_id text,module_id text,revision integer,work_id text,kind text,finished_at timestamptz,
  PRIMARY KEY(business_id,module_id,work_id));
CREATE TABLE op.preview_scenarios(id text,business_id text,module_id text,revision integer,record_type_id text,
  scenario_label text,expected text,outcome text,passed boolean,created_at timestamptz DEFAULT clock_timestamp());
INSERT INTO op.preview_scenarios VALUES ('13A','2A','6A',2,'10A','Test','accepted','accepted',true);
CREATE TABLE op.workflow_field_dependencies(business_id text,workflow_version_id text,field_id text);
CREATE TABLE op.workflow_definition_versions(id text,business_id text,published_at timestamptz,superseded_at timestamptz);
ALTER TABLE op.workflow_runs ADD COLUMN workflow_version_id text;
ALTER TABLE op.workflow_runs ADD COLUMN finished_at timestamptz;
GRANT SELECT ON op.businesses,op.business_people,op.config_modules,op.custom_record_types,op.module_fields,
  op.module_revisions,op.module_publications,op.module_relationships,op.module_activations,op.module_ongoing_work,
  op.preview_scenarios,op.workflow_field_dependencies,op.workflow_definition_versions TO fixture_runtime;
GRANT INSERT ON op.module_publications,op.module_ongoing_work TO fixture_runtime;
GRANT UPDATE (revision) ON op.module_activations TO fixture_runtime;
GRANT UPDATE (finished_at) ON op.module_ongoing_work TO fixture_runtime;
DO $fixture$
DECLARE table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY['business_people','config_modules','custom_record_types','module_fields',
    'module_revisions','module_publications','module_relationships','module_activations','module_ongoing_work',
    'preview_scenarios','workflow_field_dependencies','workflow_definition_versions']
  LOOP
    EXECUTE format('ALTER TABLE op.%I ENABLE ROW LEVEL SECURITY',table_name);
    EXECUTE format('ALTER TABLE op.%I FORCE ROW LEVEL SECURITY',table_name);
    EXECUTE format('CREATE POLICY fixture_scope ON op.%I TO fixture_runtime
      USING (business_id=nullif(current_setting(''dailio.business_id'',true),''''))
      WITH CHECK (business_id=nullif(current_setting(''dailio.business_id'',true),''''))',table_name);
  END LOOP;
END
$fixture$;
