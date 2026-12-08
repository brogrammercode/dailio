-- OP foundation schema draft. Review artifact only; no runtime imports or migration runner.
BEGIN;

CREATE ROLE op_schema_owner NOLOGIN NOSUPERUSER NOBYPASSRLS;
CREATE ROLE op_identity_runtime NOLOGIN NOSUPERUSER NOBYPASSRLS;
CREATE ROLE op_business_runtime NOLOGIN NOSUPERUSER NOBYPASSRLS;

CREATE ROLE op_onboarding_runtime NOLOGIN NOSUPERUSER NOBYPASSRLS;

CREATE ROLE op_ownership_runtime NOLOGIN NOSUPERUSER NOBYPASSRLS;
GRANT op_business_runtime TO op_ownership_runtime;

CREATE ROLE op_representative_runtime NOLOGIN NOSUPERUSER NOBYPASSRLS;

CREATE ROLE op_worker_runtime NOLOGIN NOSUPERUSER NOBYPASSRLS;
CREATE ROLE op_operator_discovery NOLOGIN NOSUPERUSER NOBYPASSRLS;
CREATE ROLE op_customer_qr_lookup NOLOGIN NOSUPERUSER NOBYPASSRLS;

CREATE SCHEMA op AUTHORIZATION op_schema_owner;
REVOKE ALL ON SCHEMA op FROM PUBLIC;
GRANT USAGE ON SCHEMA op TO op_identity_runtime, op_business_runtime, op_onboarding_runtime, op_representative_runtime, op_worker_runtime, op_operator_discovery;

SET LOCAL ROLE op_schema_owner;

CREATE DOMAIN op.platform_id AS text
  CHECK (VALUE ~ '^(0|[1-9][0-9]*)[A-Z]+$');

CREATE TABLE op.id_epoch_counters (
  epoch_milliseconds bigint PRIMARY KEY CHECK (epoch_milliseconds >= 0),
  last_sequence numeric NOT NULL CHECK (last_sequence > 0 AND last_sequence = trunc(last_sequence))
);

CREATE TABLE op.users (
  id op.platform_id PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE TABLE op.google_identities (
  issuer text NOT NULL CHECK (issuer = 'https://accounts.google.com'),
  subject text NOT NULL CHECK (length(subject) BETWEEN 1 AND 255),
  user_id op.platform_id NOT NULL REFERENCES op.users(id),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (issuer, subject),
  UNIQUE (user_id)
);

CREATE TABLE op.google_sign_in_intents (
  state_digest text PRIMARY KEY CHECK (state_digest ~ '^[0-9a-f]{64}$'),
  browser_binding_digest text NOT NULL CHECK (browser_binding_digest ~ '^[0-9a-f]{64}$'),
  nonce text NOT NULL CHECK (nonce ~ '^[A-Za-z0-9_-]{43}$'),
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz
);

CREATE TABLE op.businesses (
  id op.platform_id PRIMARY KEY,
  name text NOT NULL CHECK (length(trim(name)) > 0),
  timezone text NOT NULL DEFAULT 'Asia/Kolkata',
  status text NOT NULL CHECK (status IN ('draft', 'active', 'archived')),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE TABLE op.business_people (
  id op.platform_id PRIMARY KEY,
  business_id op.platform_id NOT NULL REFERENCES op.businesses(id),
  user_id op.platform_id REFERENCES op.users(id),
  name text NOT NULL CHECK (length(trim(name)) > 0),
  archived_at timestamptz,
  UNIQUE (business_id, id),
  UNIQUE (business_id, user_id)
);

CREATE TABLE op.business_teams (
  id op.platform_id PRIMARY KEY,
  business_id op.platform_id NOT NULL REFERENCES op.businesses(id),
  name text NOT NULL CHECK (length(trim(name)) > 0),
  UNIQUE (business_id, id)
);

CREATE TABLE op.business_team_members (
  id op.platform_id PRIMARY KEY,
  business_id op.platform_id NOT NULL,
  team_id op.platform_id NOT NULL,
  person_id op.platform_id NOT NULL,
  UNIQUE (business_id, team_id, person_id),
  FOREIGN KEY (business_id, team_id) REFERENCES op.business_teams(business_id, id),
  FOREIGN KEY (business_id, person_id) REFERENCES op.business_people(business_id, id)
);

ALTER TABLE op.businesses ENABLE ROW LEVEL SECURITY;
ALTER TABLE op.businesses FORCE ROW LEVEL SECURITY;
ALTER TABLE op.business_people ENABLE ROW LEVEL SECURITY;
ALTER TABLE op.business_people FORCE ROW LEVEL SECURITY;
ALTER TABLE op.business_teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE op.business_teams FORCE ROW LEVEL SECURITY;
ALTER TABLE op.business_team_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE op.business_team_members FORCE ROW LEVEL SECURITY;

CREATE POLICY business_scope ON op.businesses TO op_business_runtime
  USING (id = nullif(current_setting('dailio.business_id', true), ''))
  WITH CHECK (id = nullif(current_setting('dailio.business_id', true), ''));
CREATE POLICY person_scope ON op.business_people TO op_business_runtime
  USING (business_id = nullif(current_setting('dailio.business_id', true), ''))
  WITH CHECK (business_id = nullif(current_setting('dailio.business_id', true), ''));
CREATE POLICY team_scope ON op.business_teams TO op_business_runtime
  USING (business_id = nullif(current_setting('dailio.business_id', true), ''))
  WITH CHECK (business_id = nullif(current_setting('dailio.business_id', true), ''));
CREATE POLICY team_member_scope ON op.business_team_members TO op_business_runtime
  USING (business_id = nullif(current_setting('dailio.business_id', true), ''))
  WITH CHECK (business_id = nullif(current_setting('dailio.business_id', true), ''));

GRANT SELECT, INSERT ON op.users, op.google_identities TO op_identity_runtime;
GRANT SELECT, INSERT ON op.google_sign_in_intents TO op_identity_runtime;
GRANT UPDATE (consumed_at) ON op.google_sign_in_intents TO op_identity_runtime;
GRANT SELECT, INSERT ON op.id_epoch_counters TO op_identity_runtime, op_business_runtime;
GRANT UPDATE (last_sequence) ON op.id_epoch_counters TO op_identity_runtime, op_business_runtime;

-- Read grants cover this slice. Mutating grants are added with the corresponding protected commands.
GRANT SELECT ON op.businesses, op.business_people, op.business_teams, op.business_team_members
  TO op_business_runtime;
CREATE TABLE op.sessions (
  id op.platform_id PRIMARY KEY,
  user_id op.platform_id NOT NULL REFERENCES op.users(id),
  access_digest text NOT NULL UNIQUE CHECK (access_digest ~ '^[0-9a-f]{64}$'),
  email_proof text CHECK (email_proof ~ '^[0-9a-f]{64}$'),
  access_expires_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL CHECK (expires_at >= access_expires_at),
  revoked_at timestamptz
);
CREATE INDEX op_sessions_active_user ON op.sessions (user_id) WHERE revoked_at IS NULL;

CREATE TABLE op.session_refresh_tokens (
  digest text PRIMARY KEY CHECK (digest ~ '^[0-9a-f]{64}$'),
  session_id op.platform_id NOT NULL REFERENCES op.sessions(id),
  used_at timestamptz
);
CREATE INDEX op_session_refresh_family ON op.session_refresh_tokens (session_id);

GRANT SELECT, INSERT ON op.sessions, op.session_refresh_tokens TO op_identity_runtime;
GRANT UPDATE (access_digest, access_expires_at, revoked_at) ON op.sessions TO op_identity_runtime;
GRANT UPDATE (used_at) ON op.session_refresh_tokens TO op_identity_runtime;
CREATE TABLE op.business_owners (
  business_id op.platform_id NOT NULL REFERENCES op.businesses(id),
  user_id op.platform_id NOT NULL REFERENCES op.users(id),
  granted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (business_id, user_id)
);

CREATE TABLE op.business_owner_claims (
  business_id op.platform_id PRIMARY KEY REFERENCES op.businesses(id),
  claim_digest text NOT NULL UNIQUE CHECK (claim_digest ~ '^[0-9a-f]{64}$'),
  email_digest text NOT NULL CHECK (email_digest ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  accepted_user_id op.platform_id REFERENCES op.users(id),
  CHECK ((consumed_at IS NULL) = (accepted_user_id IS NULL))
);

CREATE TABLE op.business_setup_requests (
  actor_id op.platform_id NOT NULL REFERENCES op.users(id),
  key_digest text NOT NULL CHECK (key_digest ~ '^[0-9a-f]{64}$'),
  input_digest text NOT NULL CHECK (input_digest ~ '^[0-9a-f]{64}$'),
  business_id op.platform_id NOT NULL REFERENCES op.businesses(id),
  PRIMARY KEY (actor_id, key_digest)
);

CREATE TABLE op.business_setup_audit (
  id op.platform_id PRIMARY KEY,
  business_id op.platform_id NOT NULL REFERENCES op.businesses(id),
  actor_id op.platform_id NOT NULL REFERENCES op.users(id),
  event text NOT NULL CHECK (event IN ('owner_draft_created', 'representative_draft_created', 'ownership_accepted')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

ALTER TABLE op.business_owners ENABLE ROW LEVEL SECURITY;
ALTER TABLE op.business_owners FORCE ROW LEVEL SECURITY;
ALTER TABLE op.business_owner_claims ENABLE ROW LEVEL SECURITY;
ALTER TABLE op.business_owner_claims FORCE ROW LEVEL SECURITY;
ALTER TABLE op.business_setup_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE op.business_setup_requests FORCE ROW LEVEL SECURITY;
ALTER TABLE op.business_setup_audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE op.business_setup_audit FORCE ROW LEVEL SECURITY;

CREATE POLICY onboarding_business_insert ON op.businesses FOR INSERT TO op_onboarding_runtime
  WITH CHECK (id = nullif(current_setting('dailio.business_id', true), '') AND status = 'draft');

CREATE POLICY onboarding_owner_insert ON op.business_owners FOR INSERT TO op_onboarding_runtime
  WITH CHECK (business_id = nullif(current_setting('dailio.business_id', true), '')
    AND user_id = nullif(current_setting('dailio.actor_id', true), ''));

CREATE POLICY onboarding_claim ON op.business_owner_claims TO op_onboarding_runtime
  USING (business_id = nullif(current_setting('dailio.business_id', true), '')
    AND claim_digest = nullif(current_setting('dailio.owner_claim', true), ''))
  WITH CHECK (business_id = nullif(current_setting('dailio.business_id', true), '')
    AND (accepted_user_id IS NULL OR accepted_user_id = nullif(current_setting('dailio.actor_id', true), '')));

CREATE POLICY onboarding_request ON op.business_setup_requests TO op_onboarding_runtime
  USING (actor_id = nullif(current_setting('dailio.actor_id', true), ''))
  WITH CHECK (actor_id = nullif(current_setting('dailio.actor_id', true), '')
    AND business_id = nullif(current_setting('dailio.business_id', true), ''));

CREATE POLICY onboarding_audit_insert ON op.business_setup_audit FOR INSERT TO op_onboarding_runtime
  WITH CHECK (business_id = nullif(current_setting('dailio.business_id', true), '')
    AND actor_id = nullif(current_setting('dailio.actor_id', true), ''));

GRANT INSERT ON op.businesses, op.business_owners, op.business_setup_audit TO op_onboarding_runtime;
GRANT SELECT, INSERT ON op.business_setup_requests, op.business_owner_claims TO op_onboarding_runtime;
GRANT UPDATE (accepted_user_id, consumed_at) ON op.business_owner_claims TO op_onboarding_runtime;
GRANT SELECT, INSERT ON op.id_epoch_counters TO op_onboarding_runtime;
GRANT UPDATE (last_sequence) ON op.id_epoch_counters TO op_onboarding_runtime;

ALTER TABLE op.business_people ADD COLUMN intended_email text, ADD COLUMN blocked_at timestamptz;
CREATE INDEX op_business_person_intended_email ON op.business_people (business_id, intended_email)
  WHERE archived_at IS NULL;

CREATE TABLE op.business_companies (
  id op.platform_id PRIMARY KEY,
  business_id op.platform_id NOT NULL REFERENCES op.businesses(id),
  name text NOT NULL CHECK (length(trim(name)) > 0),
  archived_at timestamptz,
  UNIQUE (business_id, id)
);
CREATE TABLE op.person_capacities (
  id op.platform_id PRIMARY KEY,
  business_id op.platform_id NOT NULL,
  entity_id op.platform_id NOT NULL,
  capacity text NOT NULL CHECK (capacity IN ('staff', 'customer', 'supplier')),
  active boolean NOT NULL,
  FOREIGN KEY (business_id, entity_id) REFERENCES op.business_people (business_id, id),
  UNIQUE (business_id, entity_id, capacity)
);
CREATE TABLE op.company_capacities (
  id op.platform_id PRIMARY KEY,
  business_id op.platform_id NOT NULL,
  entity_id op.platform_id NOT NULL,
  capacity text NOT NULL CHECK (capacity IN ('customer', 'supplier')),
  active boolean NOT NULL,
  FOREIGN KEY (business_id, entity_id) REFERENCES op.business_companies (business_id, id),
  UNIQUE (business_id, entity_id, capacity)
);
CREATE TABLE op.company_contacts (
  id op.platform_id PRIMARY KEY,
  business_id op.platform_id NOT NULL,
  person_id op.platform_id NOT NULL,
  company_id op.platform_id NOT NULL,
  intended_email text NOT NULL,
  permissions text[] NOT NULL CHECK (cardinality(permissions) BETWEEN 1 AND 3
    AND permissions <@ ARRAY['company.history.read', 'company.action.submit', 'company.contacts.delegate']::text[]),
  accepted_at timestamptz,
  revoked_at timestamptz,
  FOREIGN KEY (business_id, person_id) REFERENCES op.business_people (business_id, id),
  FOREIGN KEY (business_id, company_id) REFERENCES op.business_companies (business_id, id)
);
CREATE UNIQUE INDEX op_company_contact_current ON op.company_contacts (business_id, company_id, person_id)
  WHERE revoked_at IS NULL;
CREATE TABLE op.directory_commands (
  id op.platform_id PRIMARY KEY,
  business_id op.platform_id NOT NULL REFERENCES op.businesses(id),
  actor_id op.platform_id NOT NULL REFERENCES op.users(id),
  command text NOT NULL,
  key_digest text NOT NULL CHECK (key_digest ~ '^[0-9a-f]{64}$'),
  input_digest text NOT NULL CHECK (input_digest ~ '^[0-9a-f]{64}$'),
  UNIQUE (business_id, actor_id, command, key_digest),
  UNIQUE (business_id, actor_id, id)
);
CREATE TABLE op.directory_audit (
  id op.platform_id PRIMARY KEY,
  business_id op.platform_id NOT NULL REFERENCES op.businesses(id),
  actor_id op.platform_id NOT NULL REFERENCES op.users(id),
  event text NOT NULL,
  subject_id op.platform_id NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

ALTER TABLE op.business_companies ENABLE ROW LEVEL SECURITY;
ALTER TABLE op.business_companies FORCE ROW LEVEL SECURITY;
CREATE POLICY business_companies_scope ON op.business_companies TO op_business_runtime
  USING (business_id = nullif(current_setting('dailio.business_id', true), ''))
  WITH CHECK (business_id = nullif(current_setting('dailio.business_id', true), ''));

ALTER TABLE op.person_capacities ENABLE ROW LEVEL SECURITY;
ALTER TABLE op.person_capacities FORCE ROW LEVEL SECURITY;
CREATE POLICY person_capacities_scope ON op.person_capacities TO op_business_runtime
  USING (business_id = nullif(current_setting('dailio.business_id', true), ''))
  WITH CHECK (business_id = nullif(current_setting('dailio.business_id', true), ''));

ALTER TABLE op.company_capacities ENABLE ROW LEVEL SECURITY;
ALTER TABLE op.company_capacities FORCE ROW LEVEL SECURITY;
CREATE POLICY company_capacities_scope ON op.company_capacities TO op_business_runtime
  USING (business_id = nullif(current_setting('dailio.business_id', true), ''))
  WITH CHECK (business_id = nullif(current_setting('dailio.business_id', true), ''));

ALTER TABLE op.company_contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE op.company_contacts FORCE ROW LEVEL SECURITY;
CREATE POLICY company_contacts_scope ON op.company_contacts TO op_business_runtime
  USING (business_id = nullif(current_setting('dailio.business_id', true), ''))
  WITH CHECK (business_id = nullif(current_setting('dailio.business_id', true), ''));

ALTER TABLE op.directory_commands ENABLE ROW LEVEL SECURITY;
ALTER TABLE op.directory_commands FORCE ROW LEVEL SECURITY;
CREATE POLICY directory_commands_scope ON op.directory_commands TO op_business_runtime
  USING (business_id = nullif(current_setting('dailio.business_id', true), ''))
  WITH CHECK (business_id = nullif(current_setting('dailio.business_id', true), ''));
CREATE POLICY directory_commands_actor ON op.directory_commands AS RESTRICTIVE TO op_business_runtime
  USING (actor_id = nullif(current_setting('dailio.actor_id', true), ''))
  WITH CHECK (actor_id = nullif(current_setting('dailio.actor_id', true), ''));

ALTER TABLE op.directory_audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE op.directory_audit FORCE ROW LEVEL SECURITY;
CREATE POLICY directory_audit_scope ON op.directory_audit TO op_business_runtime
  USING (business_id = nullif(current_setting('dailio.business_id', true), ''))
  WITH CHECK (business_id = nullif(current_setting('dailio.business_id', true), ''));

GRANT INSERT ON op.business_people, op.business_teams, op.business_team_members TO op_business_runtime;
GRANT UPDATE (user_id) ON op.business_people TO op_business_runtime;
GRANT SELECT, INSERT ON op.business_companies, op.person_capacities, op.company_capacities, op.company_contacts, op.directory_commands TO op_business_runtime;
GRANT UPDATE (active) ON op.person_capacities, op.company_capacities TO op_business_runtime;
GRANT UPDATE (accepted_at) ON op.company_contacts TO op_business_runtime;
GRANT INSERT ON op.directory_audit TO op_business_runtime;

CREATE TABLE op.staff_roles (
  id op.platform_id PRIMARY KEY,
  business_id op.platform_id NOT NULL REFERENCES op.businesses(id),
  name text NOT NULL CHECK (upper(trim(name)) <> 'OWNER'),
  archived_at timestamptz,
  UNIQUE (business_id, id)
);
CREATE TABLE op.staff_role_assignments (
  id op.platform_id PRIMARY KEY,
  business_id op.platform_id NOT NULL,
  person_id op.platform_id NOT NULL,
  role_id op.platform_id NOT NULL,
  revoked_at timestamptz,
  FOREIGN KEY (business_id, person_id) REFERENCES op.business_people (business_id, id),
  FOREIGN KEY (business_id, role_id) REFERENCES op.staff_roles (business_id, id)
);
CREATE UNIQUE INDEX op_staff_role_current ON op.staff_role_assignments (business_id, person_id, role_id)
  WHERE revoked_at IS NULL;
CREATE TABLE op.staff_admissions (
  id op.platform_id PRIMARY KEY,
  business_id op.platform_id NOT NULL,
  person_id op.platform_id NOT NULL,
  kind text NOT NULL CHECK (kind IN ('invite', 'request')),
  state text NOT NULL CHECK (state IN ('pending', 'accepted', 'revoked')),
  token_digest text UNIQUE CHECK (token_digest ~ '^[0-9a-f]{64}$'),
  intended_email text,
  role_ids text[],
  expires_at timestamptz,
  decided_at timestamptz,
  FOREIGN KEY (business_id, person_id) REFERENCES op.business_people (business_id, id),
  CHECK ((state = 'pending') = (decided_at IS NULL)),
  CHECK ((kind = 'invite' AND token_digest IS NOT NULL AND intended_email IS NOT NULL AND expires_at IS NOT NULL AND role_ids IS NOT NULL)
    OR (kind = 'request' AND token_digest IS NULL AND intended_email IS NULL AND expires_at IS NULL AND state <> 'revoked'))
);
CREATE UNIQUE INDEX op_pending_staff_request ON op.staff_admissions (business_id, person_id)
  WHERE kind = 'request' AND state = 'pending';

ALTER TABLE op.staff_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE op.staff_roles FORCE ROW LEVEL SECURITY;
CREATE POLICY staff_roles_scope ON op.staff_roles TO op_business_runtime
  USING (business_id = nullif(current_setting('dailio.business_id', true), ''))
  WITH CHECK (business_id = nullif(current_setting('dailio.business_id', true), ''));

ALTER TABLE op.staff_role_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE op.staff_role_assignments FORCE ROW LEVEL SECURITY;
CREATE POLICY staff_role_assignments_scope ON op.staff_role_assignments TO op_business_runtime
  USING (business_id = nullif(current_setting('dailio.business_id', true), ''))
  WITH CHECK (business_id = nullif(current_setting('dailio.business_id', true), ''));

ALTER TABLE op.staff_admissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE op.staff_admissions FORCE ROW LEVEL SECURITY;
CREATE POLICY staff_admissions_scope ON op.staff_admissions TO op_business_runtime
  USING (business_id = nullif(current_setting('dailio.business_id', true), ''))
  WITH CHECK (business_id = nullif(current_setting('dailio.business_id', true), ''));
GRANT SELECT ON op.staff_roles TO op_business_runtime;
GRANT SELECT, INSERT ON op.staff_role_assignments, op.staff_admissions TO op_business_runtime;
GRANT UPDATE (revoked_at) ON op.staff_role_assignments TO op_business_runtime;
GRANT UPDATE (state, decided_at, role_ids) ON op.staff_admissions TO op_business_runtime;

ALTER TABLE op.business_owners ADD COLUMN revoked_at timestamptz;
CREATE INDEX op_business_owner_active ON op.business_owners (business_id, user_id) WHERE revoked_at IS NULL;
CREATE POLICY direct_ownership_scope ON op.business_owners TO op_ownership_runtime
  USING (business_id = nullif(current_setting('dailio.business_id', true), ''))
  WITH CHECK (business_id = nullif(current_setting('dailio.business_id', true), ''));
GRANT SELECT, INSERT ON op.business_owners TO op_ownership_runtime;
GRANT UPDATE (revoked_at) ON op.business_owners TO op_ownership_runtime;

CREATE TABLE op.ownership_transfers (
  id op.platform_id PRIMARY KEY,
  business_id op.platform_id NOT NULL,
  outgoing_user_id op.platform_id NOT NULL,
  incoming_user_id op.platform_id NOT NULL REFERENCES op.users(id),
  incoming_person_id op.platform_id NOT NULL,
  token_digest text NOT NULL UNIQUE CHECK (token_digest ~ '^[0-9a-f]{64}$'),
  email_digest text NOT NULL CHECK (email_digest ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz NOT NULL,
  accepted_at timestamptz,
  revoked_at timestamptz,
  FOREIGN KEY (business_id, outgoing_user_id) REFERENCES op.business_owners(business_id, user_id),
  FOREIGN KEY (business_id, incoming_person_id) REFERENCES op.business_people(business_id, id),
  CHECK (outgoing_user_id <> incoming_user_id),
  CHECK (accepted_at IS NULL OR revoked_at IS NULL)
);
CREATE TABLE op.ownership_security_outbox (
  id op.platform_id PRIMARY KEY,
  business_id op.platform_id NOT NULL REFERENCES op.businesses(id),
  event text NOT NULL CHECK (event IN ('ownership_transferred', 'ownership_relinquished')),
  subject_id op.platform_id NOT NULL,
  recipient_user_ids text[] NOT NULL CHECK (cardinality(recipient_user_ids) > 0),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

ALTER TABLE op.ownership_transfers ENABLE ROW LEVEL SECURITY;
ALTER TABLE op.ownership_transfers FORCE ROW LEVEL SECURITY;
CREATE POLICY ownership_transfers_scope ON op.ownership_transfers TO op_ownership_runtime
  USING (business_id = nullif(current_setting('dailio.business_id', true), ''))
  WITH CHECK (business_id = nullif(current_setting('dailio.business_id', true), ''));

ALTER TABLE op.ownership_security_outbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE op.ownership_security_outbox FORCE ROW LEVEL SECURITY;
CREATE POLICY ownership_security_outbox_scope ON op.ownership_security_outbox TO op_ownership_runtime
  USING (business_id = nullif(current_setting('dailio.business_id', true), ''))
  WITH CHECK (business_id = nullif(current_setting('dailio.business_id', true), ''));
GRANT SELECT, INSERT ON op.ownership_transfers TO op_ownership_runtime;
GRANT UPDATE (accepted_at, revoked_at) ON op.ownership_transfers TO op_ownership_runtime;
GRANT INSERT ON op.ownership_security_outbox TO op_ownership_runtime;

CREATE TABLE op.representative_grants (
  id op.platform_id PRIMARY KEY,
  business_id op.platform_id NOT NULL REFERENCES op.businesses(id),
  representative_user_id op.platform_id NOT NULL REFERENCES op.users(id),
  granted_by op.platform_id NOT NULL,
  scopes text[] NOT NULL CHECK (cardinality(scopes) BETWEEN 1 AND 4
    AND scopes <@ ARRAY['configuration.read','configuration.edit-draft','configuration.preview','configuration.publish']::text[]),
  expires_at timestamptz NOT NULL,
  expiry_noted_at timestamptz,
  revoked_at timestamptz,
  FOREIGN KEY (business_id, granted_by) REFERENCES op.business_owners (business_id, user_id),
  CHECK (representative_user_id <> granted_by)
);
CREATE UNIQUE INDEX op_representative_grant_open ON op.representative_grants(business_id,representative_user_id)
  WHERE revoked_at IS NULL;
ALTER TABLE op.representative_grants ENABLE ROW LEVEL SECURITY;
ALTER TABLE op.representative_grants FORCE ROW LEVEL SECURITY;
CREATE POLICY representative_owner_scope ON op.representative_grants TO op_ownership_runtime
  USING (business_id = nullif(current_setting('dailio.business_id', true), ''))
  WITH CHECK (business_id = nullif(current_setting('dailio.business_id', true), ''));
CREATE POLICY representative_person_scope ON op.representative_grants FOR SELECT TO op_representative_runtime
  USING (business_id = nullif(current_setting('dailio.business_id', true), '')
    AND representative_user_id = nullif(current_setting('dailio.actor_id', true), ''));
GRANT SELECT, INSERT ON op.representative_grants TO op_ownership_runtime;
GRANT UPDATE (expires_at, expiry_noted_at, revoked_at) ON op.representative_grants TO op_ownership_runtime;
GRANT SELECT ON op.representative_grants TO op_representative_runtime;
GRANT SELECT (id,business_id,representative_user_id,scopes,revoked_at,expires_at)
  ON op.representative_grants TO op_business_runtime;
CREATE POLICY scoped_representative_configuration ON op.representative_grants FOR SELECT TO op_business_runtime
  USING (business_id=nullif(current_setting('dailio.business_id',true),'')
    AND representative_user_id=nullif(current_setting('dailio.actor_id',true),''));

CREATE TABLE op.team_role_assignments (
  id op.platform_id PRIMARY KEY,
  business_id op.platform_id NOT NULL,
  team_id op.platform_id NOT NULL,
  role_id op.platform_id NOT NULL,
  revoked_at timestamptz,
  FOREIGN KEY (business_id, team_id) REFERENCES op.business_teams (business_id, id),
  FOREIGN KEY (business_id, role_id) REFERENCES op.staff_roles (business_id, id)
);
CREATE UNIQUE INDEX op_team_role_current ON op.team_role_assignments (business_id, team_id, role_id)
  WHERE revoked_at IS NULL;
CREATE TABLE op.staff_role_permissions (
  business_id op.platform_id NOT NULL,
  role_id op.platform_id NOT NULL,
  permission text NOT NULL CHECK (permission ~ '^[a-z][a-z0-9.-]{1,119}$' AND permission !~ '^(platform|internal)\.'),
  resource_kind text NOT NULL,
  field_name text NOT NULL DEFAULT '',
  PRIMARY KEY (business_id, role_id, permission, resource_kind, field_name),
  FOREIGN KEY (business_id, role_id) REFERENCES op.staff_roles (business_id, id)
);
CREATE TABLE op.authorization_versions (
  id op.platform_id PRIMARY KEY,
  business_id op.platform_id NOT NULL REFERENCES op.businesses (id),
  published_at timestamptz,
  superseded_at timestamptz,
  UNIQUE (business_id, id)
);
CREATE UNIQUE INDEX op_authorization_one_published ON op.authorization_versions (business_id)
  WHERE published_at IS NOT NULL AND superseded_at IS NULL;
CREATE TABLE op.authorization_rules (
  id op.platform_id PRIMARY KEY,
  business_id op.platform_id NOT NULL,
  version_id op.platform_id NOT NULL,
  permission text NOT NULL,
  resource_kind text NOT NULL,
  field_name text NOT NULL DEFAULT '',
  effect text NOT NULL CHECK (effect IN ('allow','deny')),
  condition jsonb NOT NULL,
  FOREIGN KEY (business_id, version_id) REFERENCES op.authorization_versions (business_id, id)
);
CREATE INDEX op_authorization_rule_target
  ON op.authorization_rules (business_id, version_id, permission, resource_kind, field_name);

ALTER TABLE op.team_role_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE op.team_role_assignments FORCE ROW LEVEL SECURITY;
CREATE POLICY team_role_assignments_scope ON op.team_role_assignments FOR SELECT TO op_business_runtime
  USING (business_id = nullif(current_setting('dailio.business_id', true), ''));

ALTER TABLE op.staff_role_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE op.staff_role_permissions FORCE ROW LEVEL SECURITY;
CREATE POLICY staff_role_permissions_scope ON op.staff_role_permissions FOR SELECT TO op_business_runtime
  USING (business_id = nullif(current_setting('dailio.business_id', true), ''));

ALTER TABLE op.authorization_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE op.authorization_versions FORCE ROW LEVEL SECURITY;
CREATE POLICY authorization_versions_scope ON op.authorization_versions FOR SELECT TO op_business_runtime
  USING (business_id = nullif(current_setting('dailio.business_id', true), ''));

ALTER TABLE op.authorization_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE op.authorization_rules FORCE ROW LEVEL SECURITY;
CREATE POLICY authorization_rules_scope ON op.authorization_rules FOR SELECT TO op_business_runtime
  USING (business_id = nullif(current_setting('dailio.business_id', true), ''));
CREATE POLICY resolve_direct_owner ON op.business_owners FOR SELECT TO op_business_runtime
  USING (business_id = nullif(current_setting('dailio.business_id', true), ''));
GRANT SELECT ON op.team_role_assignments, op.staff_role_permissions, op.authorization_versions, op.authorization_rules,
  op.business_owners TO op_business_runtime;

ALTER TABLE op.directory_audit ADD COLUMN caller text NOT NULL CHECK (caller IN ('operator','customer-qr','representative','workflow','import','provider-event'));
ALTER TABLE op.directory_audit ADD CONSTRAINT directory_audit_scope_key UNIQUE (business_id, id);
CREATE POLICY directory_audit_actor ON op.directory_audit AS RESTRICTIVE FOR INSERT TO op_business_runtime
  WITH CHECK (actor_id = nullif(current_setting('dailio.actor_id', true), ''));

CREATE TABLE op.directory_event_outbox (
  id op.platform_id PRIMARY KEY,
  business_id op.platform_id NOT NULL,
  audit_id op.platform_id NOT NULL,
  event text NOT NULL CHECK (event IN ('person_created', 'person_linked', 'company_created', 'team_created', 'team_member_added', 'capacity_activated', 'capacity_deactivated', 'contact_granted', 'contact_accepted', 'staff_invited', 'staff_invite_accepted', 'staff_invite_revoked', 'staff_access_requested', 'staff_access_approved', 'ownership_transfer_invited', 'ownership_transfer_revoked', 'ownership_transferred', 'ownership_relinquished', 'representative_granted', 'representative_expired', 'representative_renewed', 'representative_revoked', 'customer_form_released', 'customer_form_submitted', 'media_attached', 'media_rejected', 'attendance_policy_published', 'attendance_evidence_captured', 'attendance_selfie_verified', 'attendance_clocked_in', 'attendance_clocked_out', 'attendance_punch_corrected', 'subscription_plan_version_created', 'subscription_drafted')),
  subject_id op.platform_id NOT NULL,
  actor_id op.platform_id NOT NULL REFERENCES op.users(id),
  caller text NOT NULL CHECK (caller IN ('operator','customer-qr','representative','workflow','import','provider-event')),
  schema_version integer NOT NULL CHECK (schema_version = 1),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY (business_id, audit_id) REFERENCES op.directory_audit (business_id, id),
  UNIQUE (business_id, audit_id)
);
ALTER TABLE op.directory_event_outbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE op.directory_event_outbox FORCE ROW LEVEL SECURITY;
CREATE POLICY directory_outbox_writer ON op.directory_event_outbox FOR INSERT TO op_business_runtime
  WITH CHECK (business_id = nullif(current_setting('dailio.business_id', true), '')
    AND actor_id = nullif(current_setting('dailio.actor_id', true), ''));
GRANT INSERT ON op.directory_event_outbox TO op_business_runtime;

CREATE TABLE op.directory_command_responses (
  business_id op.platform_id NOT NULL,
  actor_id op.platform_id NOT NULL,
  effect_id op.platform_id NOT NULL,
  result jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (business_id, actor_id, effect_id),
  FOREIGN KEY (business_id, actor_id, effect_id) REFERENCES op.directory_commands (business_id, actor_id, id)
);
ALTER TABLE op.directory_command_responses ENABLE ROW LEVEL SECURITY;
ALTER TABLE op.directory_command_responses FORCE ROW LEVEL SECURITY;
CREATE POLICY directory_response_actor ON op.directory_command_responses TO op_business_runtime
  USING (business_id = nullif(current_setting('dailio.business_id', true), '')
    AND actor_id = nullif(current_setting('dailio.actor_id', true), ''))
  WITH CHECK (business_id = nullif(current_setting('dailio.business_id', true), '')
    AND actor_id = nullif(current_setting('dailio.actor_id', true), ''));
GRANT SELECT, INSERT ON op.directory_command_responses TO op_business_runtime;

CREATE TABLE op.workflow_runs (
  id op.platform_id PRIMARY KEY,
  business_id op.platform_id NOT NULL REFERENCES op.businesses(id),
  UNIQUE (business_id,id)
);
CREATE TABLE op.workflow_run_steps (
  id op.platform_id PRIMARY KEY,
  business_id op.platform_id NOT NULL,
  run_id op.platform_id NOT NULL,
  completed_at timestamptz,
  FOREIGN KEY (business_id,run_id) REFERENCES op.workflow_runs(business_id,id),
  UNIQUE (business_id,run_id,id)
);
CREATE TABLE op.workflow_jobs (
  id op.platform_id PRIMARY KEY,
  business_id op.platform_id NOT NULL,
  run_id op.platform_id NOT NULL,
  occurrence_key text NOT NULL,
  due_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','claimed','completed','needs_review')),
  attempt bigint NOT NULL DEFAULT 0 CHECK (attempt >= 0),
  lease_until timestamptz,
  claimed_by op.platform_id REFERENCES op.users(id),
  last_completed_step_id op.platform_id,
  CHECK ((status = 'claimed') = (lease_until IS NOT NULL) AND (lease_until IS NOT NULL) = (claimed_by IS NOT NULL)),
  UNIQUE (business_id,run_id,occurrence_key),
  FOREIGN KEY (business_id,run_id) REFERENCES op.workflow_runs(business_id,id),
  FOREIGN KEY (business_id,run_id,last_completed_step_id) REFERENCES op.workflow_run_steps(business_id,run_id,id)
);
CREATE INDEX op_workflow_due ON op.workflow_jobs (business_id,due_at,id) WHERE status IN ('queued','claimed');

ALTER TABLE op.workflow_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE op.workflow_runs FORCE ROW LEVEL SECURITY;
CREATE POLICY workflow_runs_scope ON op.workflow_runs TO op_business_runtime, op_worker_runtime
  USING (business_id = nullif(current_setting('dailio.business_id', true), ''))
  WITH CHECK (business_id = nullif(current_setting('dailio.business_id', true), ''));

ALTER TABLE op.workflow_run_steps ENABLE ROW LEVEL SECURITY;
ALTER TABLE op.workflow_run_steps FORCE ROW LEVEL SECURITY;
CREATE POLICY workflow_run_steps_scope ON op.workflow_run_steps TO op_business_runtime, op_worker_runtime
  USING (business_id = nullif(current_setting('dailio.business_id', true), ''))
  WITH CHECK (business_id = nullif(current_setting('dailio.business_id', true), ''));

ALTER TABLE op.workflow_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE op.workflow_jobs FORCE ROW LEVEL SECURITY;
CREATE POLICY workflow_jobs_scope ON op.workflow_jobs TO op_business_runtime, op_worker_runtime
  USING (business_id = nullif(current_setting('dailio.business_id', true), ''))
  WITH CHECK (business_id = nullif(current_setting('dailio.business_id', true), ''));
GRANT SELECT ON op.workflow_runs, op.workflow_jobs, op.workflow_run_steps TO op_business_runtime, op_worker_runtime;
GRANT INSERT (id,business_id,run_id,occurrence_key,due_at) ON op.workflow_jobs TO op_business_runtime;
GRANT UPDATE (status,attempt,lease_until,claimed_by,last_completed_step_id) ON op.workflow_jobs TO op_worker_runtime;

CREATE TABLE op.workflow_definition_versions (
  id op.platform_id PRIMARY KEY,
  business_id op.platform_id NOT NULL REFERENCES op.businesses(id),
  published_at timestamptz,
  superseded_at timestamptz,
  UNIQUE (business_id,id)
);
CREATE TABLE op.workflow_definition_steps (
  id op.platform_id PRIMARY KEY,
  business_id op.platform_id NOT NULL,
  version_id op.platform_id NOT NULL,
  step_key text NOT NULL,
  parent_step_key text CHECK (parent_step_key <> step_key),
  command_id text NOT NULL,
  field_names text[] NOT NULL DEFAULT '{}',
  FOREIGN KEY (business_id,version_id) REFERENCES op.workflow_definition_versions(business_id,id),
  UNIQUE (business_id,version_id,step_key),
  FOREIGN KEY (business_id,version_id,parent_step_key) REFERENCES op.workflow_definition_steps(business_id,version_id,step_key)
);
ALTER TABLE op.workflow_runs
  ADD COLUMN workflow_version_id op.platform_id NOT NULL,
  ADD COLUMN starting_user_id op.platform_id NOT NULL REFERENCES op.users(id),
  ADD COLUMN start_key_digest text NOT NULL CHECK (start_key_digest ~ '^[0-9a-f]{64}$'),
  ADD COLUMN start_input_digest text NOT NULL CHECK (start_input_digest ~ '^[0-9a-f]{64}$'),
  ADD COLUMN finished_at timestamptz,
  ADD FOREIGN KEY (business_id,workflow_version_id) REFERENCES op.workflow_definition_versions(business_id,id),
  ADD UNIQUE (business_id,starting_user_id,start_key_digest);
ALTER TABLE op.workflow_run_steps
  ADD COLUMN step_key text NOT NULL,
  ADD COLUMN parent_step_key text CHECK (parent_step_key <> step_key),
  ADD COLUMN command_id text NOT NULL,
  ADD COLUMN resource_id op.platform_id NOT NULL,
  ADD COLUMN field_names text[] NOT NULL DEFAULT '{}',
  ADD COLUMN actor_basis jsonb NOT NULL,
  ADD COLUMN permission text NOT NULL,
  ADD COLUMN resource_kind text NOT NULL,
  ADD COLUMN policy_version_id op.platform_id,
  ADD UNIQUE (business_id,run_id,step_key),
  ADD FOREIGN KEY (business_id,run_id,parent_step_key) REFERENCES op.workflow_run_steps(business_id,run_id,step_key)
    DEFERRABLE INITIALLY DEFERRED,
  ADD FOREIGN KEY (business_id,policy_version_id) REFERENCES op.authorization_versions(business_id,id);

ALTER TABLE op.workflow_definition_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE op.workflow_definition_versions FORCE ROW LEVEL SECURITY;
CREATE POLICY workflow_definition_versions_scope ON op.workflow_definition_versions FOR SELECT TO op_business_runtime
  USING (business_id = nullif(current_setting('dailio.business_id', true), ''));

ALTER TABLE op.workflow_definition_steps ENABLE ROW LEVEL SECURITY;
ALTER TABLE op.workflow_definition_steps FORCE ROW LEVEL SECURITY;
CREATE POLICY workflow_definition_steps_scope ON op.workflow_definition_steps FOR SELECT TO op_business_runtime
  USING (business_id = nullif(current_setting('dailio.business_id', true), ''));
GRANT SELECT ON op.workflow_definition_versions, op.workflow_definition_steps TO op_business_runtime;
GRANT INSERT (id,business_id,workflow_version_id,starting_user_id,start_key_digest,start_input_digest)
  ON op.workflow_runs TO op_business_runtime;
GRANT INSERT (id,business_id,run_id,step_key,parent_step_key,command_id,resource_id,field_names,actor_basis,policy_version_id,permission,resource_kind)
  ON op.workflow_run_steps TO op_business_runtime;
GRANT UPDATE (completed_at) ON op.workflow_run_steps TO op_worker_runtime;

-- Configuration registry. Every authoring command appends an auditable revision.
CREATE TABLE op.config_modules (
  id op.platform_id PRIMARY KEY,
  business_id op.platform_id NOT NULL REFERENCES op.businesses(id),
  UNIQUE (business_id,id)
);
CREATE TABLE op.custom_record_types (
  id op.platform_id PRIMARY KEY,
  business_id op.platform_id NOT NULL,
  module_id op.platform_id NOT NULL,
  label text NOT NULL CHECK (char_length(label) BETWEEN 1 AND 120),
  FOREIGN KEY (business_id,module_id) REFERENCES op.config_modules(business_id,id),
  UNIQUE (business_id,id),
  UNIQUE (business_id,module_id,id)
);
CREATE TABLE op.module_fields (
  id op.platform_id PRIMARY KEY,
  business_id op.platform_id NOT NULL,
  module_id op.platform_id NOT NULL,
  record_type_id op.platform_id NOT NULL,
  kind text NOT NULL CHECK (kind IN ('short-text','long-text','integer','decimal','money','date','time','boolean','single-choice','multiple-choice','file','url','relationship','calculated')),
  FOREIGN KEY (business_id,module_id) REFERENCES op.config_modules(business_id,id),
  FOREIGN KEY (business_id,module_id,record_type_id) REFERENCES op.custom_record_types(business_id,module_id,id),
  UNIQUE (business_id,module_id,id),
  UNIQUE (business_id,module_id,record_type_id,id)
);
CREATE TABLE op.module_revisions (
  business_id op.platform_id NOT NULL,
  module_id op.platform_id NOT NULL,
  revision integer NOT NULL CHECK (revision > 0),
  label text NOT NULL CHECK (char_length(label) BETWEEN 1 AND 120),
  created_by op.platform_id NOT NULL REFERENCES op.users(id),
  changed_by op.platform_id NOT NULL REFERENCES op.users(id),
  changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  effect_id op.platform_id NOT NULL,
  UNIQUE (business_id,module_id,effect_id),
  change_kind text NOT NULL CHECK (change_kind IN ('module_created','field_added','field_renamed','field_archived','module_restored')),
  target_field_id op.platform_id,
  fields jsonb NOT NULL CHECK (jsonb_typeof(fields) = 'object'),
  stages jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(stages) = 'array'),
  restored_from integer,
  CHECK ((change_kind IN ('module_created','module_restored')) = (target_field_id IS NULL)),
  CHECK ((change_kind='module_restored') = (restored_from IS NOT NULL)),
  FOREIGN KEY (business_id,module_id) REFERENCES op.config_modules(business_id,id),
  FOREIGN KEY (business_id,module_id,target_field_id) REFERENCES op.module_fields(business_id,module_id,id),
  FOREIGN KEY (business_id,changed_by,effect_id) REFERENCES op.directory_commands(business_id,actor_id,id)
    DEFERRABLE INITIALLY DEFERRED,
  PRIMARY KEY (business_id,module_id,revision)
);
CREATE TABLE op.module_publications (
  business_id op.platform_id NOT NULL,
  module_id op.platform_id NOT NULL,
  revision integer NOT NULL,
  published_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  published_by op.platform_id NOT NULL REFERENCES op.users(id),
  effect_id op.platform_id NOT NULL UNIQUE,
  FOREIGN KEY (business_id,published_by,effect_id) REFERENCES op.directory_commands(business_id,actor_id,id)
    DEFERRABLE INITIALLY DEFERRED,
  FOREIGN KEY (business_id,module_id,revision) REFERENCES op.module_revisions(business_id,module_id,revision),
  PRIMARY KEY (business_id,module_id,revision)
);

ALTER TABLE op.config_modules ENABLE ROW LEVEL SECURITY;
ALTER TABLE op.config_modules FORCE ROW LEVEL SECURITY;
CREATE POLICY config_modules_scope ON op.config_modules TO op_business_runtime
  USING (business_id = nullif(current_setting('dailio.business_id', true), ''))
  WITH CHECK (business_id = nullif(current_setting('dailio.business_id', true), ''));

ALTER TABLE op.custom_record_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE op.custom_record_types FORCE ROW LEVEL SECURITY;
CREATE POLICY custom_record_types_scope ON op.custom_record_types TO op_business_runtime
  USING (business_id = nullif(current_setting('dailio.business_id', true), ''))
  WITH CHECK (business_id = nullif(current_setting('dailio.business_id', true), ''));

ALTER TABLE op.module_fields ENABLE ROW LEVEL SECURITY;
ALTER TABLE op.module_fields FORCE ROW LEVEL SECURITY;
CREATE POLICY module_fields_scope ON op.module_fields TO op_business_runtime
  USING (business_id = nullif(current_setting('dailio.business_id', true), ''))
  WITH CHECK (business_id = nullif(current_setting('dailio.business_id', true), ''));

ALTER TABLE op.module_revisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE op.module_revisions FORCE ROW LEVEL SECURITY;
CREATE POLICY module_revisions_scope ON op.module_revisions TO op_business_runtime
  USING (business_id = nullif(current_setting('dailio.business_id', true), ''))
  WITH CHECK (business_id = nullif(current_setting('dailio.business_id', true), '')
              AND changed_by = nullif(current_setting('dailio.actor_id', true), ''));

ALTER TABLE op.module_publications ENABLE ROW LEVEL SECURITY;
ALTER TABLE op.module_publications FORCE ROW LEVEL SECURITY;
CREATE POLICY module_publications_scope ON op.module_publications FOR SELECT TO op_business_runtime
  USING (business_id = nullif(current_setting('dailio.business_id', true), ''));

GRANT SELECT ON op.config_modules, op.custom_record_types, op.module_fields, op.module_revisions, op.module_publications TO op_business_runtime;
GRANT INSERT ON op.config_modules, op.custom_record_types, op.module_fields, op.module_revisions TO op_business_runtime;

-- A ready activation selects exactly one pinned publication per module.
CREATE TABLE op.module_activations (
  business_id op.platform_id NOT NULL,
  module_id op.platform_id NOT NULL,
  revision integer NOT NULL,
  disabled_at timestamptz,
  PRIMARY KEY (business_id,module_id),
  FOREIGN KEY (business_id,module_id,revision) REFERENCES op.module_publications(business_id,module_id,revision)
);
CREATE TABLE op.custom_records (
  id op.platform_id PRIMARY KEY,
  business_id op.platform_id NOT NULL,
  module_id op.platform_id NOT NULL,
  record_type_id op.platform_id NOT NULL,
  revision integer NOT NULL,
  stage_id op.platform_id,
  values jsonb NOT NULL CHECK (jsonb_typeof(values) = 'object'),
  created_by op.platform_id NOT NULL REFERENCES op.users(id),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  effect_id op.platform_id NOT NULL UNIQUE,
  FOREIGN KEY (business_id,module_id,revision) REFERENCES op.module_publications(business_id,module_id,revision),
  FOREIGN KEY (business_id,module_id,record_type_id) REFERENCES op.custom_record_types(business_id,module_id,id),
  FOREIGN KEY (business_id,created_by,effect_id) REFERENCES op.directory_commands(business_id,actor_id,id)
    DEFERRABLE INITIALLY DEFERRED,
  UNIQUE (business_id,module_id,record_type_id,id),
  UNIQUE (business_id,module_id,record_type_id,id,revision),
  UNIQUE (business_id,record_type_id,id)
);
CREATE TABLE op.custom_unique_values (
  business_id op.platform_id NOT NULL,
  module_id op.platform_id NOT NULL,
  record_type_id op.platform_id NOT NULL,
  field_id op.platform_id NOT NULL,
  value_digest text NOT NULL CHECK (value_digest ~ '^[0-9a-f]{64}$'),
  record_id op.platform_id NOT NULL,
  PRIMARY KEY (business_id,record_type_id,field_id,value_digest),
  FOREIGN KEY (business_id,module_id,record_type_id,field_id) REFERENCES op.module_fields(business_id,module_id,record_type_id,id),
  FOREIGN KEY (business_id,module_id,record_type_id,record_id) REFERENCES op.custom_records(business_id,module_id,record_type_id,id)
);
ALTER TABLE op.module_activations ENABLE ROW LEVEL SECURITY;
ALTER TABLE op.module_activations FORCE ROW LEVEL SECURITY;
CREATE POLICY module_activations_scope ON op.module_activations FOR SELECT TO op_business_runtime
  USING (business_id = nullif(current_setting('dailio.business_id', true), ''));

ALTER TABLE op.custom_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE op.custom_records FORCE ROW LEVEL SECURITY;
CREATE POLICY custom_records_scope ON op.custom_records TO op_business_runtime
  USING (business_id = nullif(current_setting('dailio.business_id', true), ''))
  WITH CHECK (business_id = nullif(current_setting('dailio.business_id', true), '')
              AND created_by = nullif(current_setting('dailio.actor_id', true), ''));

ALTER TABLE op.custom_unique_values ENABLE ROW LEVEL SECURITY;
ALTER TABLE op.custom_unique_values FORCE ROW LEVEL SECURITY;
CREATE POLICY custom_unique_values_scope ON op.custom_unique_values FOR INSERT TO op_business_runtime
  WITH CHECK (business_id = nullif(current_setting('dailio.business_id', true), ''));

CREATE POLICY module_activation_revision_scope ON op.module_activations FOR UPDATE TO op_business_runtime
  USING (business_id=nullif(current_setting('dailio.business_id',true),''))
  WITH CHECK (business_id=nullif(current_setting('dailio.business_id',true),''));
GRANT SELECT ON op.module_activations TO op_business_runtime;
GRANT UPDATE (revision) ON op.module_activations TO op_business_runtime;
GRANT INSERT ON op.custom_records, op.custom_unique_values TO op_business_runtime;

CREATE TABLE op.module_relationships (
  field_id op.platform_id PRIMARY KEY,
  business_id op.platform_id NOT NULL,
  module_id op.platform_id NOT NULL,
  source_type_id op.platform_id NOT NULL,
  target_type_id op.platform_id NOT NULL,
  cardinality text NOT NULL CHECK (cardinality IN ('one-to-one','one-to-many','many-to-many')),
  FOREIGN KEY (business_id,module_id,source_type_id,field_id) REFERENCES op.module_fields(business_id,module_id,record_type_id,id),
  FOREIGN KEY (business_id,target_type_id) REFERENCES op.custom_record_types(business_id,id),
  UNIQUE (business_id,module_id,source_type_id,field_id,target_type_id,cardinality)
);
CREATE TABLE op.custom_record_links (
  id op.platform_id PRIMARY KEY,
  business_id op.platform_id NOT NULL,
  module_id op.platform_id NOT NULL,
  source_type_id op.platform_id NOT NULL,
  source_record_id op.platform_id NOT NULL,
  source_revision integer NOT NULL,
  field_id op.platform_id NOT NULL,
  target_type_id op.platform_id NOT NULL,
  target_record_id op.platform_id NOT NULL,
  cardinality text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY (business_id,module_id,source_type_id,source_record_id,source_revision) REFERENCES op.custom_records(business_id,module_id,record_type_id,id,revision),
  FOREIGN KEY (business_id,target_type_id,target_record_id) REFERENCES op.custom_records(business_id,record_type_id,id),
  FOREIGN KEY (business_id,module_id,source_type_id,field_id,target_type_id,cardinality) REFERENCES op.module_relationships(business_id,module_id,source_type_id,field_id,target_type_id,cardinality),
  UNIQUE (business_id,source_record_id,field_id,target_record_id)
);
CREATE UNIQUE INDEX op_relationship_single_target ON op.custom_record_links (business_id,field_id,source_record_id) WHERE cardinality='one-to-one';
CREATE UNIQUE INDEX op_relationship_single_source ON op.custom_record_links (business_id,field_id,target_record_id) WHERE cardinality IN ('one-to-one','one-to-many');
CREATE INDEX op_relationship_incoming ON op.custom_record_links (business_id,target_record_id,id);

ALTER TABLE op.module_relationships ENABLE ROW LEVEL SECURITY;
ALTER TABLE op.module_relationships FORCE ROW LEVEL SECURITY;
CREATE POLICY module_relationships_scope ON op.module_relationships TO op_business_runtime
  USING (business_id = nullif(current_setting('dailio.business_id', true), ''))
  WITH CHECK (business_id = nullif(current_setting('dailio.business_id', true), ''));

ALTER TABLE op.custom_record_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE op.custom_record_links FORCE ROW LEVEL SECURITY;
CREATE POLICY custom_record_links_scope ON op.custom_record_links TO op_business_runtime
  USING (business_id = nullif(current_setting('dailio.business_id', true), ''))
  WITH CHECK (business_id = nullif(current_setting('dailio.business_id', true), ''));

GRANT SELECT, INSERT ON op.module_relationships, op.custom_record_links TO op_business_runtime;
GRANT SELECT (id,business_id,module_id,record_type_id,revision,values,created_by,created_at) ON op.custom_records TO op_business_runtime;

CREATE TABLE op.custom_record_views (
  id op.platform_id PRIMARY KEY,
  business_id op.platform_id NOT NULL,
  module_id op.platform_id NOT NULL,
  record_type_id op.platform_id NOT NULL,
  actor_id op.platform_id NOT NULL REFERENCES op.users(id),
  definition_revision integer NOT NULL,
  label text NOT NULL CHECK (char_length(label) BETWEEN 1 AND 120),
  criteria jsonb NOT NULL CHECK (jsonb_typeof(criteria)='object'),
  effect_id op.platform_id NOT NULL UNIQUE,
  UNIQUE (business_id,record_type_id,actor_id,label),
  FOREIGN KEY (business_id,module_id,record_type_id) REFERENCES op.custom_record_types(business_id,module_id,id),
  FOREIGN KEY (business_id,module_id,definition_revision) REFERENCES op.module_publications(business_id,module_id,revision),
  FOREIGN KEY (business_id,actor_id,effect_id) REFERENCES op.directory_commands(business_id,actor_id,id)
    DEFERRABLE INITIALLY DEFERRED
);
CREATE INDEX op_records_type_created ON op.custom_records (business_id,record_type_id,created_at,id);
ALTER TABLE op.custom_record_views ENABLE ROW LEVEL SECURITY;
ALTER TABLE op.custom_record_views FORCE ROW LEVEL SECURITY;
CREATE POLICY custom_record_views_scope ON op.custom_record_views TO op_business_runtime
  USING (business_id = nullif(current_setting('dailio.business_id', true), '')
         AND actor_id = nullif(current_setting('dailio.actor_id', true), ''))
  WITH CHECK (business_id = nullif(current_setting('dailio.business_id', true), '')
              AND actor_id = nullif(current_setting('dailio.actor_id', true), ''));
GRANT SELECT, INSERT ON op.custom_record_views TO op_business_runtime;

CREATE TABLE op.workflow_field_dependencies (
  business_id op.platform_id NOT NULL,
  workflow_version_id op.platform_id NOT NULL,
  module_id op.platform_id NOT NULL,
  field_id op.platform_id NOT NULL,
  PRIMARY KEY (business_id,workflow_version_id,field_id),
  FOREIGN KEY (business_id,workflow_version_id) REFERENCES op.workflow_definition_versions(business_id,id),
  FOREIGN KEY (business_id,module_id,field_id) REFERENCES op.module_fields(business_id,module_id,id)
);
CREATE INDEX op_workflow_dependency_field ON op.workflow_field_dependencies (business_id,field_id,workflow_version_id);
ALTER TABLE op.workflow_field_dependencies ENABLE ROW LEVEL SECURITY;
ALTER TABLE op.workflow_field_dependencies FORCE ROW LEVEL SECURITY;
CREATE POLICY workflow_field_dependencies_scope ON op.workflow_field_dependencies FOR SELECT TO op_business_runtime
  USING (business_id = nullif(current_setting('dailio.business_id', true), ''));
GRANT SELECT ON op.workflow_field_dependencies TO op_business_runtime;

CREATE TABLE op.preview_scenarios (
  id op.platform_id PRIMARY KEY,
  business_id op.platform_id NOT NULL,
  module_id op.platform_id NOT NULL,
  revision integer NOT NULL,
  record_type_id op.platform_id NOT NULL,
  actor_id op.platform_id NOT NULL REFERENCES op.users(id),
  scenario jsonb NOT NULL CHECK (jsonb_typeof(scenario)='object'),
  scenario_label text NOT NULL,
  simulated_at timestamptz NOT NULL,
  expected text NOT NULL CHECK (expected IN ('accepted','denied','invalid')),
  outcome text NOT NULL CHECK (outcome IN ('accepted','denied','invalid')),
  passed boolean NOT NULL,
  simulated_effects jsonb NOT NULL CHECK (jsonb_typeof(simulated_effects)='array'),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  effect_id op.platform_id NOT NULL UNIQUE,
  FOREIGN KEY (business_id,module_id,revision) REFERENCES op.module_revisions(business_id,module_id,revision),
  FOREIGN KEY (business_id,module_id,record_type_id) REFERENCES op.custom_record_types(business_id,module_id,id),
  FOREIGN KEY (business_id,actor_id,effect_id) REFERENCES op.directory_commands(business_id,actor_id,id)
    DEFERRABLE INITIALLY DEFERRED
);
CREATE INDEX op_preview_scenario_revision ON op.preview_scenarios (business_id,module_id,revision,created_at,id);
ALTER TABLE op.preview_scenarios ENABLE ROW LEVEL SECURITY;
ALTER TABLE op.preview_scenarios FORCE ROW LEVEL SECURITY;
CREATE POLICY preview_scenarios_scope ON op.preview_scenarios FOR INSERT TO op_business_runtime
  WITH CHECK (business_id = nullif(current_setting('dailio.business_id', true), '')
              AND actor_id = nullif(current_setting('dailio.actor_id', true), ''));
GRANT INSERT ON op.preview_scenarios TO op_business_runtime;

CREATE TABLE op.module_ongoing_work (
  business_id op.platform_id NOT NULL,
  module_id op.platform_id NOT NULL,
  revision integer NOT NULL,
  work_id op.platform_id NOT NULL,
  kind text NOT NULL CHECK (kind IN ('attendance','subscription','approval','workflow-review')),
  started_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  finished_at timestamptz,
  PRIMARY KEY (business_id,module_id,work_id),
  FOREIGN KEY (business_id,module_id,revision) REFERENCES op.module_publications(business_id,module_id,revision)
);
CREATE INDEX op_work_module_open ON op.module_ongoing_work (business_id,module_id) WHERE finished_at IS NULL;
ALTER TABLE op.module_ongoing_work ENABLE ROW LEVEL SECURITY;
ALTER TABLE op.module_ongoing_work FORCE ROW LEVEL SECURITY;
CREATE POLICY module_work_scope ON op.module_ongoing_work TO op_business_runtime
  USING (business_id=nullif(current_setting('dailio.business_id',true),''))
  WITH CHECK (business_id=nullif(current_setting('dailio.business_id',true),''));
GRANT SELECT, INSERT ON op.module_ongoing_work TO op_business_runtime;
GRANT UPDATE (finished_at) ON op.module_ongoing_work TO op_business_runtime;

ALTER TABLE op.module_revisions ADD FOREIGN KEY (business_id,module_id,restored_from) REFERENCES op.module_publications(business_id,module_id,revision);
CREATE POLICY module_publications_insert ON op.module_publications FOR INSERT TO op_business_runtime
  WITH CHECK (business_id=nullif(current_setting('dailio.business_id',true),'')
              AND published_by=nullif(current_setting('dailio.actor_id',true),''));
GRANT INSERT ON op.module_publications TO op_business_runtime;
CREATE POLICY preview_evidence_scope ON op.preview_scenarios FOR SELECT TO op_business_runtime
  USING (business_id=nullif(current_setting('dailio.business_id',true),''));
GRANT SELECT (id,business_id,module_id,revision,record_type_id,scenario_label,expected,outcome,passed,created_at)
  ON op.preview_scenarios TO op_business_runtime;

CREATE TABLE op.template_versions (
  id op.platform_id PRIMARY KEY,
  label text NOT NULL CHECK (char_length(label) BETWEEN 1 AND 120),
  blueprint jsonb NOT NULL CHECK (jsonb_typeof(blueprint)='object')
);
CREATE TABLE op.template_previews (
  id op.platform_id PRIMARY KEY,
  business_id op.platform_id NOT NULL REFERENCES op.businesses(id),
  actor_id op.platform_id NOT NULL REFERENCES op.users(id),
  template_version_id op.platform_id NOT NULL REFERENCES op.template_versions(id),
  UNIQUE (business_id,actor_id,id),
  FOREIGN KEY (business_id,actor_id,id) REFERENCES op.directory_commands(business_id,actor_id,id)
    DEFERRABLE INITIALLY DEFERRED
);
CREATE TABLE op.template_applications (
  id op.platform_id PRIMARY KEY,
  business_id op.platform_id NOT NULL,
  actor_id op.platform_id NOT NULL,
  preview_id op.platform_id NOT NULL,
  UNIQUE (business_id,actor_id,preview_id),
  FOREIGN KEY (business_id,actor_id,preview_id) REFERENCES op.template_previews(business_id,actor_id,id),
  FOREIGN KEY (business_id,actor_id,id) REFERENCES op.directory_commands(business_id,actor_id,id)
    DEFERRABLE INITIALLY DEFERRED
);
CREATE TABLE op.module_qr_purposes (
  id op.platform_id PRIMARY KEY,
  business_id op.platform_id NOT NULL,
  module_id op.platform_id NOT NULL,
  purpose text NOT NULL CHECK (purpose='custom-form'),
  label text NOT NULL CHECK (char_length(label) BETWEEN 1 AND 120),
  FOREIGN KEY (business_id,module_id) REFERENCES op.config_modules(business_id,id)
);
ALTER TABLE op.template_previews ENABLE ROW LEVEL SECURITY;
ALTER TABLE op.template_previews FORCE ROW LEVEL SECURITY;
CREATE POLICY template_previews_scope ON op.template_previews TO op_business_runtime
  USING (business_id=nullif(current_setting('dailio.business_id',true),'')
         AND actor_id=nullif(current_setting('dailio.actor_id',true),''))
  WITH CHECK (business_id=nullif(current_setting('dailio.business_id',true),'')
              AND actor_id=nullif(current_setting('dailio.actor_id',true),''));
ALTER TABLE op.template_applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE op.template_applications FORCE ROW LEVEL SECURITY;
CREATE POLICY template_applications_scope ON op.template_applications FOR INSERT TO op_business_runtime
  WITH CHECK (business_id=nullif(current_setting('dailio.business_id',true),'')
              AND actor_id=nullif(current_setting('dailio.actor_id',true),''));
ALTER TABLE op.module_qr_purposes ENABLE ROW LEVEL SECURITY;
ALTER TABLE op.module_qr_purposes FORCE ROW LEVEL SECURITY;
CREATE POLICY module_qr_purposes_scope ON op.module_qr_purposes TO op_business_runtime
  USING (business_id=nullif(current_setting('dailio.business_id',true),''))
  WITH CHECK (business_id=nullif(current_setting('dailio.business_id',true),''));
CREATE POLICY template_role_permissions_insert ON op.staff_role_permissions FOR INSERT TO op_business_runtime
  WITH CHECK (business_id=nullif(current_setting('dailio.business_id',true),'')
    AND field_name='' AND (permission,resource_kind) IN (('custom.records.create','custom-record-type'),
      ('custom.records.list','custom-record-type'),('custom.records.read','custom-record')));
GRANT SELECT ON op.template_versions TO op_business_runtime;
GRANT SELECT, INSERT ON op.template_previews TO op_business_runtime;
GRANT INSERT ON op.template_applications, op.module_qr_purposes, op.staff_roles, op.staff_role_permissions TO op_business_runtime;


CREATE TABLE op.business_entitlements (
  business_id op.platform_id NOT NULL REFERENCES op.businesses(id),
  capability text NOT NULL,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz,
  revoked_at timestamptz,
  PRIMARY KEY (business_id,capability),
  CHECK (ends_at IS NULL OR ends_at>starts_at)
);
CREATE TABLE op.module_activation_providers (
  business_id op.platform_id NOT NULL,
  module_id op.platform_id NOT NULL,
  provider_key text NOT NULL,
  PRIMARY KEY (business_id,module_id,provider_key),
  FOREIGN KEY (business_id,module_id) REFERENCES op.config_modules(business_id,id)
);
CREATE TABLE op.business_provider_readiness (
  business_id op.platform_id NOT NULL REFERENCES op.businesses(id),
  provider_key text NOT NULL,
  verified_at timestamptz NOT NULL,
  revoked_at timestamptz,
  PRIMARY KEY (business_id,provider_key)
);
CREATE TABLE op.module_activation_attempts (
  id op.platform_id PRIMARY KEY,
  business_id op.platform_id NOT NULL,
  module_id op.platform_id NOT NULL,
  revision integer NOT NULL,
  actor_id op.platform_id NOT NULL REFERENCES op.users(id),
  state text NOT NULL CHECK (state IN ('pending','active','disabled')),
  checks jsonb NOT NULL CHECK (jsonb_typeof(checks)='object'),
  checked_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY (business_id,module_id,revision) REFERENCES op.module_publications(business_id,module_id,revision),
  FOREIGN KEY (business_id,actor_id,id) REFERENCES op.directory_commands(business_id,actor_id,id)
    DEFERRABLE INITIALLY DEFERRED
);
ALTER TABLE op.business_entitlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE op.business_entitlements FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped_entitlement_read ON op.business_entitlements FOR SELECT TO op_business_runtime
  USING (business_id=nullif(current_setting('dailio.business_id',true),''));
ALTER TABLE op.module_activation_providers ENABLE ROW LEVEL SECURITY;
ALTER TABLE op.module_activation_providers FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped_required_provider_read ON op.module_activation_providers FOR SELECT TO op_business_runtime
  USING (business_id=nullif(current_setting('dailio.business_id',true),''));
ALTER TABLE op.business_provider_readiness ENABLE ROW LEVEL SECURITY;
ALTER TABLE op.business_provider_readiness FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped_provider_readiness_read ON op.business_provider_readiness FOR SELECT TO op_business_runtime
  USING (business_id=nullif(current_setting('dailio.business_id',true),''));
ALTER TABLE op.module_activation_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE op.module_activation_attempts FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped_activation_audit ON op.module_activation_attempts FOR INSERT TO op_business_runtime
  WITH CHECK (business_id=nullif(current_setting('dailio.business_id',true),'')
              AND actor_id=nullif(current_setting('dailio.actor_id',true),''));
CREATE POLICY module_activations_insert ON op.module_activations FOR INSERT TO op_business_runtime
  WITH CHECK (business_id=nullif(current_setting('dailio.business_id',true),''));
GRANT SELECT ON op.business_entitlements, op.module_activation_providers, op.business_provider_readiness TO op_business_runtime;
GRANT INSERT ON op.module_activations, op.module_activation_attempts TO op_business_runtime;
GRANT UPDATE (disabled_at) ON op.module_activations TO op_business_runtime;


CREATE TABLE op.workflow_graph_drafts (
  id op.platform_id PRIMARY KEY,
  business_id op.platform_id NOT NULL,
  module_id op.platform_id NOT NULL,
  module_revision integer NOT NULL,
  author_id op.platform_id NOT NULL REFERENCES op.users(id),
  effect_id op.platform_id NOT NULL UNIQUE,
  label text NOT NULL CHECK (char_length(label) BETWEEN 1 AND 120),
  trigger_key text NOT NULL,
  emitted_keys text[] NOT NULL,
  definition jsonb NOT NULL CHECK (jsonb_typeof(definition)='object'),
  field_ids text[] NOT NULL,
  UNIQUE (business_id,id),
  FOREIGN KEY (business_id,module_id,module_revision) REFERENCES op.module_revisions(business_id,module_id,revision),
  FOREIGN KEY (business_id,author_id,effect_id) REFERENCES op.directory_commands(business_id,actor_id,id)
    DEFERRABLE INITIALLY DEFERRED
);
ALTER TABLE op.workflow_definition_versions ADD COLUMN graph_draft_id op.platform_id;
ALTER TABLE op.workflow_definition_versions ADD FOREIGN KEY (business_id,graph_draft_id) REFERENCES op.workflow_graph_drafts(business_id,id);
ALTER TABLE op.workflow_graph_drafts ENABLE ROW LEVEL SECURITY;
ALTER TABLE op.workflow_graph_drafts FORCE ROW LEVEL SECURITY;
CREATE POLICY workflow_graph_drafts_read ON op.workflow_graph_drafts FOR SELECT TO op_business_runtime
  USING (business_id=nullif(current_setting('dailio.business_id',true),''));
CREATE POLICY workflow_graph_drafts_insert ON op.workflow_graph_drafts FOR INSERT TO op_business_runtime
  WITH CHECK (business_id=nullif(current_setting('dailio.business_id',true),'')
    AND author_id=nullif(current_setting('dailio.actor_id',true),''));
GRANT SELECT, INSERT ON op.workflow_graph_drafts TO op_business_runtime;


CREATE TABLE op.workflow_graph_progress (
  business_id op.platform_id NOT NULL,
  run_id op.platform_id NOT NULL,
  definition jsonb NOT NULL CHECK (jsonb_typeof(definition)='object'),
  state jsonb NOT NULL CHECK (jsonb_typeof(state)='object'),
  jobs jsonb NOT NULL CHECK (jsonb_typeof(jobs)='object'),
  bindings jsonb NOT NULL CHECK (jsonb_typeof(bindings)='object'),
  PRIMARY KEY (business_id,run_id),
  FOREIGN KEY (business_id,run_id) REFERENCES op.workflow_runs(business_id,id)
);
CREATE TABLE op.workflow_graph_decisions (
  business_id op.platform_id NOT NULL,
  run_id op.platform_id NOT NULL,
  node_key text NOT NULL,
  step_id op.platform_id NOT NULL,
  outcome text NOT NULL CHECK (outcome IN ('success','failure')),
  decided_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (business_id,run_id,node_key),
  FOREIGN KEY (business_id,run_id,step_id) REFERENCES op.workflow_run_steps(business_id,run_id,id)
);
ALTER TABLE op.workflow_graph_progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE op.workflow_graph_progress FORCE ROW LEVEL SECURITY;
CREATE POLICY workflow_graph_progress_scope ON op.workflow_graph_progress TO op_business_runtime,op_worker_runtime
  USING (business_id=nullif(current_setting('dailio.business_id',true),''))
  WITH CHECK (business_id=nullif(current_setting('dailio.business_id',true),''));
ALTER TABLE op.workflow_graph_decisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE op.workflow_graph_decisions FORCE ROW LEVEL SECURITY;
CREATE POLICY workflow_graph_decisions_scope ON op.workflow_graph_decisions TO op_worker_runtime,op_business_runtime
  USING (business_id=nullif(current_setting('dailio.business_id',true),''))
  WITH CHECK (business_id=nullif(current_setting('dailio.business_id',true),''));
GRANT SELECT ON op.workflow_graph_progress TO op_business_runtime,op_worker_runtime;
GRANT INSERT ON op.workflow_graph_progress TO op_business_runtime;
GRANT UPDATE (state) ON op.workflow_graph_progress TO op_worker_runtime;
GRANT SELECT ON op.workflow_graph_decisions TO op_business_runtime;
GRANT INSERT ON op.workflow_graph_decisions TO op_worker_runtime;
GRANT UPDATE (finished_at) ON op.workflow_runs TO op_worker_runtime,op_business_runtime;
GRANT INSERT (id,business_id,run_id,occurrence_key,due_at) ON op.workflow_jobs TO op_worker_runtime;
CREATE POLICY graph_worker_job_insert ON op.workflow_jobs AS RESTRICTIVE FOR INSERT TO op_worker_runtime
  WITH CHECK (occurrence_key LIKE 'graph-step:%' AND EXISTS (
    SELECT 1 FROM op.workflow_graph_progress AS progress
    WHERE progress.business_id=workflow_jobs.business_id AND progress.run_id=workflow_jobs.run_id
      AND (progress.state->'ready') ? substring(occurrence_key from 12)
      AND progress.jobs->>substring(occurrence_key from 12)=workflow_jobs.id
  ));


CREATE TABLE op.workflow_event_buffer (
  business_id op.platform_id NOT NULL REFERENCES op.businesses(id),
  id op.platform_id NOT NULL,
  event_key text NOT NULL,
  correlation_kind text NOT NULL CHECK (correlation_kind IN ('record','workflow')),
  correlation_id op.platform_id NOT NULL,
  occurred_at timestamptz NOT NULL,
  received_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (occurred_at<=received_at),
  PRIMARY KEY (business_id,id)
);
CREATE TABLE op.workflow_waits (
  business_id op.platform_id NOT NULL,
  run_id op.platform_id NOT NULL,
  node_key text NOT NULL,
  event_key text NOT NULL,
  correlation_kind text NOT NULL CHECK (correlation_kind IN ('record','workflow')),
  correlation_id op.platform_id NOT NULL,
  opened_at timestamptz NOT NULL,
  due_at timestamptz NOT NULL CHECK (due_at>opened_at),
  status text NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting','matched','timed-out')),
  matched_event_id op.platform_id,
  completed_at timestamptz,
  PRIMARY KEY (business_id,run_id,node_key),
  UNIQUE (business_id,run_id,matched_event_id),
  FOREIGN KEY (business_id,run_id) REFERENCES op.workflow_runs(business_id,id),
  FOREIGN KEY (business_id,matched_event_id) REFERENCES op.workflow_event_buffer(business_id,id),
  CHECK ((status='matched')=(matched_event_id IS NOT NULL) AND (status='waiting')=(completed_at IS NULL))
);
CREATE INDEX op_event_match ON op.workflow_event_buffer(business_id,event_key,correlation_kind,correlation_id,occurred_at,received_at,id);
CREATE INDEX op_pending_wait_match ON op.workflow_waits(business_id,event_key,correlation_kind,correlation_id,run_id) WHERE status='waiting';
CREATE INDEX op_pending_wait_due ON op.workflow_waits(business_id,due_at,run_id) WHERE status='waiting';
ALTER TABLE op.workflow_event_buffer ENABLE ROW LEVEL SECURITY;
ALTER TABLE op.workflow_event_buffer FORCE ROW LEVEL SECURITY;
CREATE POLICY workflow_event_buffer_scope ON op.workflow_event_buffer TO op_business_runtime,op_worker_runtime
  USING (business_id=nullif(current_setting('dailio.business_id',true),''))
  WITH CHECK (business_id=nullif(current_setting('dailio.business_id',true),''));
ALTER TABLE op.workflow_waits ENABLE ROW LEVEL SECURITY;
ALTER TABLE op.workflow_waits FORCE ROW LEVEL SECURITY;
CREATE POLICY workflow_waits_scope ON op.workflow_waits TO op_business_runtime,op_worker_runtime
  USING (business_id=nullif(current_setting('dailio.business_id',true),''))
  WITH CHECK (business_id=nullif(current_setting('dailio.business_id',true),''));
GRANT SELECT ON op.workflow_event_buffer,op.workflow_waits TO op_business_runtime,op_worker_runtime;
GRANT INSERT ON op.workflow_event_buffer TO op_worker_runtime;
GRANT INSERT ON op.workflow_waits TO op_business_runtime,op_worker_runtime;
GRANT UPDATE (status,matched_event_id,completed_at) ON op.workflow_waits TO op_business_runtime,op_worker_runtime;


CREATE TABLE op.workflow_tasks (
  id op.platform_id PRIMARY KEY,
  business_id op.platform_id NOT NULL,
  run_id op.platform_id NOT NULL,
  task_key text NOT NULL,
  open_digest text NOT NULL CHECK (open_digest ~ '^[0-9a-f]{64}$'),
  initiator_id op.platform_id NOT NULL REFERENCES op.users(id),
  exclude_initiator boolean NOT NULL,
  mode text NOT NULL CHECK (mode IN ('work','any','all','threshold')),
  required_votes integer,
  deadline_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'open',
  claimant_id op.platform_id REFERENCES op.users(id),
  version integer NOT NULL DEFAULT 1 CHECK (version>0),
  CHECK ((mode='threshold')=(required_votes IS NOT NULL) AND (required_votes IS NULL OR required_votes>0)),
  CHECK ((mode='work' AND status IN ('open','claimed','completed')) OR (mode<>'work' AND status IN ('open','approved','rejected'))),
  CHECK ((status IN ('claimed','completed'))=(claimant_id IS NOT NULL)),
  FOREIGN KEY (business_id,run_id) REFERENCES op.workflow_runs(business_id,id),
  UNIQUE (business_id,id),
  UNIQUE (business_id,run_id,task_key)
);
CREATE TABLE op.workflow_task_eligible (
  business_id op.platform_id NOT NULL,
  task_id op.platform_id NOT NULL,
  user_id op.platform_id NOT NULL REFERENCES op.users(id),
  PRIMARY KEY (business_id,task_id,user_id),
  FOREIGN KEY (business_id,task_id) REFERENCES op.workflow_tasks(business_id,id)
);
CREATE TABLE op.workflow_task_delegations (
  id op.platform_id PRIMARY KEY,
  business_id op.platform_id NOT NULL,
  task_id op.platform_id NOT NULL,
  proposed_by op.platform_id NOT NULL,
  recipient_id op.platform_id NOT NULL,
  offered_version integer NOT NULL CHECK (offered_version>0),
  accepted_at timestamptz,
  CHECK (proposed_by<>recipient_id),
  FOREIGN KEY (business_id,task_id,proposed_by) REFERENCES op.workflow_task_eligible(business_id,task_id,user_id),
  FOREIGN KEY (business_id,task_id,recipient_id) REFERENCES op.workflow_task_eligible(business_id,task_id,user_id)
);
CREATE UNIQUE INDEX op_work_task_open_delegation ON op.workflow_task_delegations(business_id,task_id) WHERE accepted_at IS NULL;
CREATE TABLE op.workflow_task_votes (
  business_id op.platform_id NOT NULL,
  task_id op.platform_id NOT NULL,
  voter_id op.platform_id NOT NULL,
  decision text NOT NULL CHECK (decision IN ('approve','reject')),
  cast_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (business_id,task_id,voter_id),
  FOREIGN KEY (business_id,task_id,voter_id) REFERENCES op.workflow_task_eligible(business_id,task_id,user_id)
);
CREATE TABLE op.workflow_task_history (
  id op.platform_id PRIMARY KEY,
  business_id op.platform_id NOT NULL,
  task_id op.platform_id NOT NULL,
  actor_id op.platform_id NOT NULL REFERENCES op.users(id),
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
    EXECUTE format('CREATE POLICY task_business_scope ON op.%I TO op_business_runtime
      USING (business_id=nullif(current_setting(''dailio.business_id'',true),''''))
      WITH CHECK (business_id=nullif(current_setting(''dailio.business_id'',true),''''))',table_name);
  END LOOP;
END
$task_policies$;
GRANT SELECT, INSERT ON op.workflow_tasks,op.workflow_task_eligible,op.workflow_task_delegations,op.workflow_task_votes TO op_business_runtime;
GRANT INSERT ON op.workflow_task_history TO op_business_runtime;
GRANT UPDATE (status,claimant_id,version) ON op.workflow_tasks TO op_business_runtime;
GRANT UPDATE (accepted_at) ON op.workflow_task_delegations TO op_business_runtime;
CREATE POLICY workflow_worker_task_status ON op.workflow_tasks FOR SELECT TO op_worker_runtime
  USING (business_id=nullif(current_setting('dailio.business_id',true),''));
GRANT SELECT (business_id,run_id,status) ON op.workflow_tasks TO op_worker_runtime;


ALTER TABLE op.workflow_jobs ADD COLUMN retry_floor bigint NOT NULL DEFAULT 0
  CHECK (retry_floor >= 0 AND retry_floor <= attempt);
ALTER TABLE op.workflow_jobs ADD COLUMN review_code text CHECK (
  review_code IN ('transient-exhausted','uncertain-external','permanent') AND status='needs_review');
GRANT UPDATE (due_at,review_code) ON op.workflow_jobs TO op_worker_runtime;
GRANT UPDATE (status,due_at,retry_floor,review_code) ON op.workflow_jobs TO op_business_runtime;
CREATE TABLE op.workflow_recovery_audit (
  id op.platform_id PRIMARY KEY,
  business_id op.platform_id NOT NULL,
  run_id op.platform_id NOT NULL,
  job_id op.platform_id NOT NULL REFERENCES op.workflow_jobs(id),
  actor_id op.platform_id NOT NULL REFERENCES op.users(id),
  prior_attempt bigint NOT NULL,
  reason text NOT NULL CHECK (reason IN ('dependency-restored','temporary-error-resolved')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY (business_id,run_id) REFERENCES op.workflow_runs(business_id,id),
  FOREIGN KEY (business_id,actor_id,id) REFERENCES op.directory_commands(business_id,actor_id,id)
    DEFERRABLE INITIALLY DEFERRED
);
CREATE TABLE op.held_workflow_intents (
  id op.platform_id PRIMARY KEY,
  business_id op.platform_id NOT NULL,
  run_id op.platform_id NOT NULL,
  step_id op.platform_id NOT NULL,
  approval_task_id op.platform_id NOT NULL,
  requested_by op.platform_id NOT NULL REFERENCES op.users(id),
  command_id text NOT NULL,
  resource_id op.platform_id NOT NULL,
  expected_version bigint NOT NULL CHECK (expected_version>0),
  input jsonb NOT NULL CHECK (jsonb_typeof(input)='object'),
  input_digest text NOT NULL CHECK (input_digest ~ '^[0-9a-f]{64}$'),
  requested_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (business_id,id,step_id),
  UNIQUE (business_id,approval_task_id),
  FOREIGN KEY (business_id,run_id,step_id) REFERENCES op.workflow_run_steps(business_id,run_id,id),
  FOREIGN KEY (business_id,approval_task_id) REFERENCES op.workflow_tasks(business_id,id),
  FOREIGN KEY (business_id,requested_by,id) REFERENCES op.directory_commands(business_id,actor_id,id)
    DEFERRABLE INITIALLY DEFERRED
);
CREATE TABLE op.held_workflow_receipts (
  business_id op.platform_id NOT NULL,
  intent_id op.platform_id NOT NULL,
  step_id op.platform_id NOT NULL,
  executed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (business_id,intent_id),
  UNIQUE (business_id,step_id),
  FOREIGN KEY (business_id,intent_id,step_id) REFERENCES op.held_workflow_intents(business_id,id,step_id)
);
ALTER TABLE op.workflow_recovery_audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE op.workflow_recovery_audit FORCE ROW LEVEL SECURITY;
CREATE POLICY workflow_recovery_audit_insert ON op.workflow_recovery_audit FOR INSERT TO op_business_runtime
  WITH CHECK (business_id=nullif(current_setting('dailio.business_id',true),'')
    AND actor_id=nullif(current_setting('dailio.actor_id',true),''));
ALTER TABLE op.held_workflow_intents ENABLE ROW LEVEL SECURITY;
ALTER TABLE op.held_workflow_intents FORCE ROW LEVEL SECURITY;
CREATE POLICY held_intent_scope ON op.held_workflow_intents TO op_business_runtime,op_worker_runtime
  USING (business_id=nullif(current_setting('dailio.business_id',true),''))
  WITH CHECK (business_id=nullif(current_setting('dailio.business_id',true),'')
    AND requested_by=nullif(current_setting('dailio.actor_id',true),''));
ALTER TABLE op.held_workflow_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE op.held_workflow_receipts FORCE ROW LEVEL SECURITY;
CREATE POLICY held_receipt_scope ON op.held_workflow_receipts TO op_business_runtime,op_worker_runtime
  USING (business_id=nullif(current_setting('dailio.business_id',true),''))
  WITH CHECK (business_id=nullif(current_setting('dailio.business_id',true),''));
GRANT SELECT ON op.held_workflow_intents,op.held_workflow_receipts TO op_business_runtime,op_worker_runtime;
GRANT INSERT ON op.workflow_recovery_audit,op.held_workflow_intents TO op_business_runtime;
GRANT INSERT ON op.held_workflow_receipts TO op_worker_runtime;
GRANT SELECT (id) ON op.workflow_tasks TO op_worker_runtime;


CREATE POLICY discovery_self_owners ON op.business_owners FOR SELECT TO op_operator_discovery
  USING (user_id=nullif(current_setting('dailio.actor_id',true),''));
CREATE POLICY discovery_self_people ON op.business_people FOR SELECT TO op_operator_discovery
  USING (user_id=nullif(current_setting('dailio.actor_id',true),''));
CREATE POLICY discovery_self_capacities ON op.person_capacities FOR SELECT TO op_operator_discovery
  USING (capacity='staff' AND active AND EXISTS (
    SELECT 1 FROM op.business_people AS person WHERE person.business_id=person_capacities.business_id
      AND person.id=person_capacities.entity_id AND person.user_id=nullif(current_setting('dailio.actor_id',true),'')
      AND person.blocked_at IS NULL AND person.archived_at IS NULL
  ));
CREATE POLICY discovery_operator_businesses ON op.businesses FOR SELECT TO op_operator_discovery
  USING (status='active' AND (EXISTS (
      SELECT 1 FROM op.business_owners AS owner WHERE owner.business_id=businesses.id
        AND owner.user_id=nullif(current_setting('dailio.actor_id',true),'') AND owner.revoked_at IS NULL
    ) OR EXISTS (
      SELECT 1 FROM op.business_people AS person JOIN op.person_capacities AS capacity
        ON capacity.business_id=person.business_id AND capacity.entity_id=person.id
      WHERE person.business_id=businesses.id AND person.user_id=nullif(current_setting('dailio.actor_id',true),'')
        AND person.blocked_at IS NULL AND person.archived_at IS NULL AND capacity.capacity='staff' AND capacity.active
    )) AND NOT EXISTS (
      SELECT 1 FROM op.business_people AS person WHERE person.business_id=businesses.id
        AND person.user_id=nullif(current_setting('dailio.actor_id',true),'') AND person.blocked_at IS NOT NULL
    ));
GRANT SELECT (id,name,status) ON op.businesses TO op_operator_discovery;
GRANT SELECT (business_id,user_id,revoked_at) ON op.business_owners TO op_operator_discovery;
GRANT SELECT (id,business_id,user_id,blocked_at,archived_at) ON op.business_people TO op_operator_discovery;
GRANT SELECT (business_id,entity_id,capacity,active) ON op.person_capacities TO op_operator_discovery;


CREATE TABLE op.operator_record_drafts (
  id op.platform_id PRIMARY KEY,
  business_id op.platform_id NOT NULL,
  actor_id op.platform_id NOT NULL REFERENCES op.users(id),
  module_id op.platform_id NOT NULL,
  record_type_id op.platform_id NOT NULL,
  definition_revision integer NOT NULL,
  version integer NOT NULL DEFAULT 1 CHECK (version>0),
  draft_values jsonb NOT NULL CHECK (jsonb_typeof(draft_values)='object'),
  saved_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY (business_id,module_id,record_type_id) REFERENCES op.custom_record_types(business_id,module_id,id),
  FOREIGN KEY (business_id,module_id,definition_revision) REFERENCES op.module_publications(business_id,module_id,revision)
);
CREATE INDEX op_private_drafts_listing ON op.operator_record_drafts(business_id,actor_id,saved_at,id);
ALTER TABLE op.operator_record_drafts ENABLE ROW LEVEL SECURITY;
ALTER TABLE op.operator_record_drafts FORCE ROW LEVEL SECURITY;
CREATE POLICY operator_owns_draft ON op.operator_record_drafts TO op_business_runtime
  USING (business_id=nullif(current_setting('dailio.business_id',true),'')
    AND actor_id=nullif(current_setting('dailio.actor_id',true),''))
  WITH CHECK (business_id=nullif(current_setting('dailio.business_id',true),'')
    AND actor_id=nullif(current_setting('dailio.actor_id',true),''));
GRANT SELECT, INSERT ON op.operator_record_drafts TO op_business_runtime;
GRANT UPDATE (draft_values,version,saved_at) ON op.operator_record_drafts TO op_business_runtime;


-- System-provisioned navigation identifiers. Application roles cannot update these columns.
ALTER TABLE op.businesses ADD COLUMN customer_qr uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE;
ALTER TABLE op.business_people ADD COLUMN customer_qr uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE;
ALTER TABLE op.module_qr_purposes ADD COLUMN customer_qr uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE;
GRANT USAGE ON SCHEMA op TO op_customer_qr_lookup;
GRANT SELECT (id,customer_qr) ON op.businesses TO op_customer_qr_lookup;
GRANT SELECT (id,business_id,customer_qr) ON op.business_people,op.module_qr_purposes TO op_customer_qr_lookup;
CREATE POLICY lookup_business_qr ON op.businesses FOR SELECT TO op_customer_qr_lookup
  USING (customer_qr=nullif(current_setting('dailio.customer_qr',true),'')::uuid);
CREATE POLICY lookup_person_qr ON op.business_people FOR SELECT TO op_customer_qr_lookup
  USING (customer_qr=nullif(current_setting('dailio.customer_qr',true),'')::uuid);
CREATE POLICY lookup_module_qr ON op.module_qr_purposes FOR SELECT TO op_customer_qr_lookup
  USING (customer_qr=nullif(current_setting('dailio.customer_qr',true),'')::uuid);
GRANT SELECT ON op.module_qr_purposes TO op_business_runtime;

ALTER TABLE op.module_qr_purposes ADD UNIQUE (business_id,module_id,id);
CREATE TABLE op.customer_form_releases (
  business_id op.platform_id NOT NULL, purpose_id op.platform_id NOT NULL,
  module_id op.platform_id NOT NULL, record_type_id op.platform_id NOT NULL, revision integer NOT NULL,
  field_ids text[] NOT NULL CHECK (cardinality(field_ids) BETWEEN 1 AND 32),
  released_by op.platform_id NOT NULL REFERENCES op.users(id), effect_id op.platform_id NOT NULL UNIQUE,
  PRIMARY KEY (business_id,purpose_id,revision),
  FOREIGN KEY (business_id,module_id,purpose_id) REFERENCES op.module_qr_purposes(business_id,module_id,id),
  FOREIGN KEY (business_id,module_id,record_type_id) REFERENCES op.custom_record_types(business_id,module_id,id),
  FOREIGN KEY (business_id,module_id,revision) REFERENCES op.module_publications(business_id,module_id,revision),
  FOREIGN KEY (business_id,released_by,effect_id) REFERENCES op.directory_commands(business_id,actor_id,id)
    DEFERRABLE INITIALLY DEFERRED
);
ALTER TABLE op.customer_form_releases ENABLE ROW LEVEL SECURITY;
ALTER TABLE op.customer_form_releases FORCE ROW LEVEL SECURITY;
CREATE POLICY customer_form_release_scope ON op.customer_form_releases TO op_business_runtime
  USING (business_id=nullif(current_setting('dailio.business_id',true),''))
  WITH CHECK (business_id=nullif(current_setting('dailio.business_id',true),'')
    AND released_by=nullif(current_setting('dailio.actor_id',true),''));
GRANT SELECT, INSERT ON op.customer_form_releases TO op_business_runtime;

ALTER TABLE op.custom_records ADD UNIQUE (business_id,id);
-- Saved record attachment metadata. The bytes remain in authenticated object storage.
CREATE TABLE op.record_media (
  id op.platform_id PRIMARY KEY, business_id op.platform_id NOT NULL,
  record_id op.platform_id NOT NULL, added_by op.platform_id NOT NULL REFERENCES op.users(id),
  mime text NOT NULL CHECK (mime IN ('image/jpeg','image/png','image/webp','application/pdf','text/csv',
    'application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document')),
  expected_bytes integer NOT NULL CHECK (expected_bytes BETWEEN 1 AND 3145728),
  expected_digest text NOT NULL CHECK (expected_digest ~ '^[a-f0-9]{64}),
  state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','quarantined','failed','rejected','ready')),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (business_id,record_id,id), UNIQUE (business_id,record_id,expected_digest),
  FOREIGN KEY (business_id,record_id) REFERENCES op.custom_records(business_id,id)
);
ALTER TABLE op.record_media ENABLE ROW LEVEL SECURITY;
ALTER TABLE op.record_media FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped_record_media ON op.record_media TO op_business_runtime
  USING (business_id=nullif(current_setting('dailio.business_id',true),''))
  WITH CHECK (business_id=nullif(current_setting('dailio.business_id',true),'')
    AND added_by=nullif(current_setting('dailio.actor_id',true),''));
GRANT SELECT,INSERT ON op.record_media TO op_business_runtime;
GRANT UPDATE (state,updated_at) ON op.record_media TO op_business_runtime;

-- Attendance policy publications are append-only and effect-bound.
CREATE TABLE op.attendance_policy_versions (
  id op.platform_id PRIMARY KEY, business_id op.platform_id NOT NULL REFERENCES op.businesses(id),
  binding_kind text NOT NULL CHECK (binding_kind IN ('business','role','person')),
  binding_id op.platform_id NOT NULL, revision integer NOT NULL CHECK (revision > 0),
  role_id op.platform_id GENERATED ALWAYS AS (CASE WHEN binding_kind='role' THEN binding_id END) STORED,
  person_id op.platform_id GENERATED ALWAYS AS (CASE WHEN binding_kind='person' THEN binding_id END) STORED,
  priority integer NOT NULL CHECK ((binding_kind='role' AND priority BETWEEN 1 AND 10000) OR
                                 (binding_kind<>'role' AND priority=0)),
  rules jsonb NOT NULL CHECK (jsonb_typeof(rules)='object'),
  published_by op.platform_id NOT NULL REFERENCES op.users(id),
  effect_id op.platform_id NOT NULL UNIQUE, published_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (business_id,id), UNIQUE (business_id,binding_kind,binding_id,revision),
  CHECK (binding_kind<>'business' OR binding_id=business_id),
  FOREIGN KEY (business_id,role_id) REFERENCES op.staff_roles(business_id,id),
  FOREIGN KEY (business_id,person_id) REFERENCES op.business_people(business_id,id),
  FOREIGN KEY (business_id,published_by,effect_id) REFERENCES op.directory_commands(business_id,actor_id,id)
    DEFERRABLE INITIALLY DEFERRED
);
ALTER TABLE op.attendance_policy_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE op.attendance_policy_versions FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped_attendance_policy ON op.attendance_policy_versions TO op_business_runtime
  USING (business_id=nullif(current_setting('dailio.business_id',true),''))
  WITH CHECK (business_id=nullif(current_setting('dailio.business_id',true),'')
    AND published_by=nullif(current_setting('dailio.actor_id',true),''));
GRANT SELECT,INSERT ON op.attendance_policy_versions TO op_business_runtime;

CREATE TABLE op.attendance_evidence (
  id op.platform_id PRIMARY KEY, business_id op.platform_id NOT NULL,
  person_id op.platform_id NOT NULL, actor_id op.platform_id NOT NULL REFERENCES op.users(id),
  direction text NOT NULL CHECK (direction IN ('in','out')),
  policy_id op.platform_id NOT NULL, snapshot jsonb NOT NULL CHECK (jsonb_typeof(snapshot)='object'),
  confirmed boolean NOT NULL, qr_verified boolean NOT NULL, location jsonb, photo jsonb,
  photo_state text CHECK (photo_state IN ('pending','ready','rejected')), photo_at timestamptz,
  expires_at timestamptz NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  effect_id op.platform_id NOT NULL UNIQUE,
  CHECK ((photo IS NULL)=(photo_state IS NULL)),
  CHECK ((photo_state IS NOT DISTINCT FROM 'ready')=(photo_at IS NOT NULL)),
  UNIQUE (business_id,person_id,id),
  FOREIGN KEY (business_id,person_id) REFERENCES op.business_people(business_id,id),
  FOREIGN KEY (business_id,policy_id) REFERENCES op.attendance_policy_versions(business_id,id),
  FOREIGN KEY (business_id,actor_id,effect_id) REFERENCES op.directory_commands(business_id,actor_id,id)
    DEFERRABLE INITIALLY DEFERRED
);
ALTER TABLE op.attendance_evidence ENABLE ROW LEVEL SECURITY;
ALTER TABLE op.attendance_evidence FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped_attendance_evidence ON op.attendance_evidence TO op_business_runtime
  USING (business_id=nullif(current_setting('dailio.business_id',true),'')
    AND actor_id=nullif(current_setting('dailio.actor_id',true),''))
  WITH CHECK (business_id=nullif(current_setting('dailio.business_id',true),'')
    AND actor_id=nullif(current_setting('dailio.actor_id',true),''));
GRANT SELECT,INSERT ON op.attendance_evidence TO op_business_runtime;
GRANT UPDATE (photo_state,photo_at) ON op.attendance_evidence TO op_business_runtime;

CREATE TABLE op.attendance_sessions (
  id op.platform_id PRIMARY KEY, business_id op.platform_id NOT NULL,
  person_id op.platform_id NOT NULL, policy_id op.platform_id NOT NULL,
  snapshot jsonb NOT NULL CHECK (jsonb_typeof(snapshot)='object' AND snapshot->>'policyId'=policy_id::text),
  opened_at timestamptz NOT NULL, opened_local_day date NOT NULL,
  closed_at timestamptz, closed_local_day date,
  CHECK ((closed_at IS NULL)=(closed_local_day IS NULL) AND (closed_at IS NULL OR closed_at>=opened_at)),
  UNIQUE (business_id,person_id,id),
  FOREIGN KEY (business_id,person_id) REFERENCES op.business_people(business_id,id),
  FOREIGN KEY (business_id,policy_id) REFERENCES op.attendance_policy_versions(business_id,id)
);
CREATE UNIQUE INDEX one_open_attendance_session ON op.attendance_sessions(business_id,person_id)
  WHERE closed_at IS NULL;
CREATE TABLE op.attendance_punches (
  id op.platform_id PRIMARY KEY, business_id op.platform_id NOT NULL,
  person_id op.platform_id NOT NULL, session_id op.platform_id NOT NULL, evidence_id op.platform_id NOT NULL,
  direction text NOT NULL CHECK (direction IN ('in','out')),
  recorded_at timestamptz NOT NULL, local_day date NOT NULL,
  actor_id op.platform_id NOT NULL REFERENCES op.users(id), effect_id op.platform_id NOT NULL UNIQUE,
  UNIQUE(business_id,person_id,id), UNIQUE(business_id,evidence_id), UNIQUE(business_id,session_id,direction),
  FOREIGN KEY (business_id,person_id,session_id) REFERENCES op.attendance_sessions(business_id,person_id,id),
  FOREIGN KEY (business_id,person_id,evidence_id) REFERENCES op.attendance_evidence(business_id,person_id,id),
  FOREIGN KEY (business_id,actor_id,effect_id) REFERENCES op.directory_commands(business_id,actor_id,id)
    DEFERRABLE INITIALLY DEFERRED
);
CREATE TABLE op.attendance_punch_corrections (
  id op.platform_id PRIMARY KEY, business_id op.platform_id NOT NULL,
  person_id op.platform_id NOT NULL, punch_id op.platform_id NOT NULL, revision int NOT NULL CHECK (revision>0),
  corrected_at timestamptz NOT NULL, local_day date NOT NULL, reason text NOT NULL CHECK (char_length(reason) BETWEEN 1 AND 500),
  actor_id op.platform_id NOT NULL REFERENCES op.users(id), effect_id op.platform_id NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (business_id,punch_id,revision),
  FOREIGN KEY (business_id,person_id,punch_id) REFERENCES op.attendance_punches(business_id,person_id,id),
  FOREIGN KEY (business_id,actor_id,effect_id) REFERENCES op.directory_commands(business_id,actor_id,id)
    DEFERRABLE INITIALLY DEFERRED
);
ALTER TABLE op.attendance_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE op.attendance_sessions FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped_attendance_sessions ON op.attendance_sessions TO op_business_runtime
  USING (business_id=nullif(current_setting('dailio.business_id',true),''))
  WITH CHECK (business_id=nullif(current_setting('dailio.business_id',true),''));
ALTER TABLE op.attendance_punches ENABLE ROW LEVEL SECURITY;
ALTER TABLE op.attendance_punches FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped_attendance_punches ON op.attendance_punches TO op_business_runtime
  USING (business_id=nullif(current_setting('dailio.business_id',true),''))
  WITH CHECK (business_id=nullif(current_setting('dailio.business_id',true),'')
    AND actor_id=nullif(current_setting('dailio.actor_id',true),''));
ALTER TABLE op.attendance_punch_corrections ENABLE ROW LEVEL SECURITY;
ALTER TABLE op.attendance_punch_corrections FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped_attendance_corrections ON op.attendance_punch_corrections TO op_business_runtime
  USING (business_id=nullif(current_setting('dailio.business_id',true),''))
  WITH CHECK (business_id=nullif(current_setting('dailio.business_id',true),'')
    AND actor_id=nullif(current_setting('dailio.actor_id',true),''));
GRANT SELECT,INSERT ON op.attendance_sessions,op.attendance_punches,op.attendance_punch_corrections TO op_business_runtime;
GRANT UPDATE (closed_at,closed_local_day) ON op.attendance_sessions TO op_business_runtime;

CREATE TABLE op.subscription_plans (
  id op.platform_id PRIMARY KEY, business_id op.platform_id NOT NULL REFERENCES op.businesses(id),
  created_by op.platform_id NOT NULL REFERENCES op.users(id), created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE(business_id,id)
);
CREATE TABLE op.subscription_plan_versions (
  id op.platform_id PRIMARY KEY, business_id op.platform_id NOT NULL,
  plan_id op.platform_id NOT NULL, revision int NOT NULL CHECK (revision>0),
  label text NOT NULL CHECK (char_length(label) BETWEEN 1 AND 120),
  currency text NOT NULL CHECK (currency='INR'), price_minor bigint NOT NULL CHECK (price_minor>=0),
  duration_unit text NOT NULL CHECK (duration_unit IN ('day','month','year')),
  duration_count int NOT NULL CHECK (duration_count BETWEEN 1 AND 3650),
  authored_by op.platform_id NOT NULL REFERENCES op.users(id), effect_id op.platform_id NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE(business_id,plan_id,revision), UNIQUE(business_id,plan_id,id),
  FOREIGN KEY(business_id,plan_id) REFERENCES op.subscription_plans(business_id,id),
  FOREIGN KEY(business_id,authored_by,effect_id) REFERENCES op.directory_commands(business_id,actor_id,id)
    DEFERRABLE INITIALLY DEFERRED
);
CREATE TABLE op.subscriptions (
  id op.platform_id PRIMARY KEY, business_id op.platform_id NOT NULL,
  person_id op.platform_id NOT NULL, plan_id op.platform_id NOT NULL, plan_version_id op.platform_id NOT NULL,
  state text NOT NULL DEFAULT 'draft' CHECK (state IN ('draft','upcoming','active','paused','completed','cancelled')),
  starts_on date NOT NULL, terms_snapshot jsonb NOT NULL CHECK(jsonb_typeof(terms_snapshot)='object'),
  created_by op.platform_id NOT NULL REFERENCES op.users(id), effect_id op.platform_id NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(), UNIQUE(business_id,id),
  FOREIGN KEY(business_id,person_id) REFERENCES op.business_people(business_id,id),
  FOREIGN KEY(business_id,plan_id,plan_version_id) REFERENCES op.subscription_plan_versions(business_id,plan_id,id),
  FOREIGN KEY(business_id,created_by,effect_id) REFERENCES op.directory_commands(business_id,actor_id,id)
    DEFERRABLE INITIALLY DEFERRED
);
ALTER TABLE op.subscription_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE op.subscription_plans FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped_subscription_plans ON op.subscription_plans TO op_business_runtime
  USING(business_id=nullif(current_setting('dailio.business_id',true),''))
  WITH CHECK(business_id=nullif(current_setting('dailio.business_id',true),'')
    AND created_by=nullif(current_setting('dailio.actor_id',true),''));
ALTER TABLE op.subscription_plan_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE op.subscription_plan_versions FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped_subscription_versions ON op.subscription_plan_versions TO op_business_runtime
  USING(business_id=nullif(current_setting('dailio.business_id',true),''))
  WITH CHECK(business_id=nullif(current_setting('dailio.business_id',true),'')
    AND authored_by=nullif(current_setting('dailio.actor_id',true),''));
ALTER TABLE op.subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE op.subscriptions FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped_subscriptions ON op.subscriptions TO op_business_runtime
  USING(business_id=nullif(current_setting('dailio.business_id',true),''))
  WITH CHECK(business_id=nullif(current_setting('dailio.business_id',true),'')
    AND created_by=nullif(current_setting('dailio.actor_id',true),''));
GRANT SELECT,INSERT ON op.subscription_plans,op.subscription_plan_versions,op.subscriptions TO op_business_runtime;

COMMIT;
