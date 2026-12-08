-- OP foundation schema draft. Review artifact only; no runtime imports or migration runner.
BEGIN;

CREATE ROLE op_schema_owner NOLOGIN NOSUPERUSER NOBYPASSRLS;
CREATE ROLE op_identity_runtime NOLOGIN NOSUPERUSER NOBYPASSRLS;
CREATE ROLE op_business_runtime NOLOGIN NOSUPERUSER NOBYPASSRLS;

CREATE ROLE op_onboarding_runtime NOLOGIN NOSUPERUSER NOBYPASSRLS;

CREATE SCHEMA op AUTHORIZATION op_schema_owner;
REVOKE ALL ON SCHEMA op FROM PUBLIC;
GRANT USAGE ON SCHEMA op TO op_identity_runtime, op_business_runtime, op_onboarding_runtime;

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

COMMIT;
