-- Synthetic extension for concurrent task commands in the isolated native database.
ALTER TABLE op.workflow_runs ADD COLUMN starting_user_id text;
INSERT INTO op.workflow_runs(business_id,id,starting_user_id) VALUES ('2A','3D','1A');
INSERT INTO op.business_owners VALUES ('2A','1Q',NULL);
CREATE TABLE op.person_capacities(business_id text,entity_id text,capacity text,active boolean);
GRANT SELECT ON op.person_capacities TO fixture_runtime;
GRANT UPDATE (finished_at) ON op.workflow_runs TO fixture_runtime;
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
  FOREIGN KEY (business_id,run_id) REFERENCES op.workflow_runs(business_id,id),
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
    EXECUTE format('CREATE POLICY task_business_scope ON op.%I TO fixture_runtime
      USING (business_id=nullif(current_setting(''dailio.business_id'',true),''''))
      WITH CHECK (business_id=nullif(current_setting(''dailio.business_id'',true),''''))',table_name);
  END LOOP;
END
$task_policies$;
GRANT SELECT, INSERT ON op.workflow_tasks,op.workflow_task_eligible,op.workflow_task_delegations,op.workflow_task_votes TO fixture_runtime;
GRANT INSERT ON op.workflow_task_history TO fixture_runtime;
GRANT UPDATE (status,claimant_id,version) ON op.workflow_tasks TO fixture_runtime;
GRANT UPDATE (accepted_at) ON op.workflow_task_delegations TO fixture_runtime;
