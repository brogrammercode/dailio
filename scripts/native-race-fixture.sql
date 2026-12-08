-- Synthetic fixture only. The runner creates an isolated loopback cluster and a blank database.
CREATE SCHEMA op;
CREATE TABLE op.id_epoch_counters (epoch_milliseconds bigint PRIMARY KEY, last_sequence numeric NOT NULL);
CREATE TABLE op.business_owners (business_id text NOT NULL, user_id text NOT NULL, revoked_at timestamptz, PRIMARY KEY (business_id,user_id));
INSERT INTO op.business_owners VALUES ('2A','1A',NULL), ('2A','1B',NULL), ('2B','1A',NULL);
CREATE TABLE op.directory_commands (
  id text PRIMARY KEY, business_id text NOT NULL, actor_id text NOT NULL, command text NOT NULL,
  key_digest text NOT NULL, input_digest text NOT NULL,
  UNIQUE(business_id,actor_id,command,key_digest), UNIQUE(business_id,actor_id,id)
);
CREATE TABLE op.directory_command_responses (
  business_id text NOT NULL, actor_id text NOT NULL, effect_id text NOT NULL, result jsonb NOT NULL,
  FOREIGN KEY(business_id,actor_id,effect_id) REFERENCES op.directory_commands(business_id,actor_id,id),
  PRIMARY KEY(business_id,actor_id,effect_id)
);
CREATE TABLE op.directory_audit (
  id text PRIMARY KEY, business_id text NOT NULL, actor_id text NOT NULL, event text NOT NULL,
  subject_id text NOT NULL, caller text NOT NULL, UNIQUE(business_id,id)
);
CREATE TABLE op.directory_event_outbox (
  id text PRIMARY KEY, business_id text NOT NULL, audit_id text NOT NULL, actor_id text NOT NULL,
  event text NOT NULL, subject_id text NOT NULL, caller text NOT NULL, schema_version integer NOT NULL,
  FOREIGN KEY(business_id,audit_id) REFERENCES op.directory_audit(business_id,id)
);
CREATE TABLE op.ownership_security_outbox (
  id text PRIMARY KEY, business_id text NOT NULL, event text NOT NULL,
  subject_id text NOT NULL, recipient_user_ids text[] NOT NULL
);
CREATE TABLE op.workflow_runs (business_id text NOT NULL, id text NOT NULL, PRIMARY KEY(business_id,id));
INSERT INTO op.workflow_runs VALUES ('2A','3A'),('2B','3B');
CREATE TABLE op.workflow_run_steps (
  id text NOT NULL, business_id text NOT NULL, run_id text NOT NULL, completed_at timestamptz,
  UNIQUE(business_id,run_id,id)
);
CREATE TABLE op.workflow_jobs (
  id text PRIMARY KEY, business_id text NOT NULL, run_id text NOT NULL, occurrence_key text NOT NULL,
  status text NOT NULL DEFAULT 'queued', due_at timestamptz NOT NULL, attempt bigint NOT NULL DEFAULT 0,
  lease_until timestamptz, claimed_by text, last_completed_step_id text,
  UNIQUE(business_id,run_id,occurrence_key),
  FOREIGN KEY(business_id,run_id) REFERENCES op.workflow_runs(business_id,id),
  FOREIGN KEY(business_id,run_id,last_completed_step_id) REFERENCES op.workflow_run_steps(business_id,run_id,id)
);
GRANT USAGE ON SCHEMA op TO fixture_runtime;
GRANT SELECT, INSERT, UPDATE ON op.id_epoch_counters, op.workflow_jobs TO fixture_runtime;
GRANT SELECT ON op.workflow_runs, op.workflow_run_steps, op.business_owners TO fixture_runtime;
GRANT UPDATE (revoked_at) ON op.business_owners TO fixture_runtime;
GRANT SELECT, INSERT ON op.directory_commands, op.directory_command_responses TO fixture_runtime;
GRANT INSERT ON op.directory_audit, op.directory_event_outbox, op.ownership_security_outbox TO fixture_runtime;
DO $fixture$
DECLARE table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY['business_owners','directory_commands','directory_command_responses',
    'directory_audit','directory_event_outbox','ownership_security_outbox','workflow_runs','workflow_run_steps','workflow_jobs']
  LOOP
    EXECUTE format('ALTER TABLE op.%I ENABLE ROW LEVEL SECURITY', table_name);
    EXECUTE format('ALTER TABLE op.%I FORCE ROW LEVEL SECURITY', table_name);
    EXECUTE format(
      'CREATE POLICY fixture_business ON op.%I TO fixture_runtime
       USING (business_id = nullif(current_setting(''dailio.business_id'',true),''''))
       WITH CHECK (business_id = nullif(current_setting(''dailio.business_id'',true),''''))', table_name
    );
  END LOOP;
END
$fixture$;
