-- Synthetic extension for the disposable native race database.
CREATE TABLE op.workflow_graph_progress (business_id text,run_id text,definition jsonb,state jsonb,jobs jsonb,bindings jsonb,
  PRIMARY KEY(business_id,run_id));
CREATE TABLE op.workflow_event_buffer (
  business_id text,id text,event_key text,correlation_kind text,correlation_id text,occurred_at timestamptz,
  received_at timestamptz DEFAULT clock_timestamp(),PRIMARY KEY(business_id,id));
CREATE TABLE op.workflow_waits (
  business_id text,run_id text,node_key text,event_key text,correlation_kind text,correlation_id text,
  opened_at timestamptz,due_at timestamptz,status text DEFAULT 'waiting',matched_event_id text,completed_at timestamptz,
  PRIMARY KEY (business_id,run_id,node_key),UNIQUE(business_id,run_id,matched_event_id));
INSERT INTO op.workflow_runs(business_id,id) VALUES ('2A','3C');
GRANT SELECT,INSERT ON op.workflow_graph_progress,op.workflow_event_buffer,op.workflow_waits TO fixture_runtime;
GRANT UPDATE (state) ON op.workflow_graph_progress TO fixture_runtime;
GRANT UPDATE (status,matched_event_id,completed_at) ON op.workflow_waits TO fixture_runtime;
GRANT UPDATE (finished_at) ON op.workflow_runs TO fixture_runtime;
DO $fixture$
DECLARE table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY['workflow_graph_progress','workflow_event_buffer','workflow_waits']
  LOOP
    EXECUTE format('ALTER TABLE op.%I ENABLE ROW LEVEL SECURITY',table_name);
    EXECUTE format('ALTER TABLE op.%I FORCE ROW LEVEL SECURITY',table_name);
    EXECUTE format('CREATE POLICY fixture_scope ON op.%I TO fixture_runtime
      USING (business_id=nullif(current_setting(''dailio.business_id'',true),''''))
      WITH CHECK (business_id=nullif(current_setting(''dailio.business_id'',true),''''))',table_name);
  END LOOP;
END
$fixture$;
