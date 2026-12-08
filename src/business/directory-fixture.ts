/// <reference types="emscripten" />
import type { TestContext } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { createPgConfig } from "@electric-sql/pglite/node-postgres";
import { Pool } from "pg";
import type {
  BusinessAuthority,
  CommandCaller,
} from "../platform/business-access.js";

export const businessA = "2A";
export const businessB = "2B";

export function actor(
  actorId: string,
  businessId: string,
  permissions: readonly string[],
  caller: CommandCaller = "operator",
): BusinessAuthority {
  return {
    actorId,
    businessId,
    caller,
    active: true,
    effectivePermissions: new Set(permissions),
  };
}

export async function directoryFixture(
  t: TestContext,
  extend?: (db: PGlite) => Promise<void>,
) {
  const db = new PGlite();
  const pool = new Pool({ ...createPgConfig(db), max: 1 });
  t.after(async () => {
    await pool.end();
    await db.close();
  });
  // Disposable test schema only. Never load the OP review draft.
  await db.exec(`
    CREATE ROLE fixture_directory NOLOGIN NOSUPERUSER NOBYPASSRLS;
    CREATE SCHEMA op;
    GRANT USAGE ON SCHEMA op TO fixture_directory;
    CREATE TABLE op.id_epoch_counters (epoch_milliseconds bigint PRIMARY KEY, last_sequence numeric NOT NULL);
    CREATE TABLE op.business_people (
      id text PRIMARY KEY, business_id text NOT NULL, name text NOT NULL, user_id text, intended_email text,
      archived_at timestamptz, blocked_at timestamptz, UNIQUE(business_id,id), UNIQUE(business_id,user_id)
    );
    CREATE TABLE op.business_companies (
      id text PRIMARY KEY, business_id text NOT NULL, name text, archived_at timestamptz, UNIQUE(business_id,id)
    );
    CREATE TABLE op.business_teams (id text PRIMARY KEY, business_id text NOT NULL, name text, UNIQUE(business_id,id));
    CREATE TABLE op.business_team_members (
      id text PRIMARY KEY, business_id text NOT NULL, team_id text NOT NULL, person_id text NOT NULL,
      UNIQUE(business_id,team_id,person_id),
      FOREIGN KEY(business_id,team_id) REFERENCES op.business_teams(business_id,id),
      FOREIGN KEY(business_id,person_id) REFERENCES op.business_people(business_id,id)
    );
    CREATE TABLE op.person_capacities (
      id text PRIMARY KEY, business_id text NOT NULL, entity_id text NOT NULL, capacity text NOT NULL, active boolean NOT NULL,
      FOREIGN KEY(business_id,entity_id) REFERENCES op.business_people(business_id,id), UNIQUE(business_id,entity_id,capacity)
    );
    CREATE TABLE op.company_capacities (
      id text PRIMARY KEY, business_id text NOT NULL, entity_id text NOT NULL, capacity text NOT NULL, active boolean NOT NULL,
      FOREIGN KEY(business_id,entity_id) REFERENCES op.business_companies(business_id,id), UNIQUE(business_id,entity_id,capacity)
    );
    CREATE TABLE op.company_contacts (
      id text PRIMARY KEY, business_id text NOT NULL, person_id text NOT NULL, company_id text NOT NULL,
      intended_email text NOT NULL, permissions text[] NOT NULL, accepted_at timestamptz, revoked_at timestamptz,
      FOREIGN KEY(business_id,person_id) REFERENCES op.business_people(business_id,id),
      FOREIGN KEY(business_id,company_id) REFERENCES op.business_companies(business_id,id)
    );
    CREATE UNIQUE INDEX fixture_contact_current ON op.company_contacts(business_id,company_id,person_id) WHERE revoked_at IS NULL;
    CREATE TABLE op.directory_commands (
      id text PRIMARY KEY, business_id text NOT NULL, actor_id text NOT NULL, command text NOT NULL,
      key_digest text NOT NULL, input_digest text NOT NULL,
      UNIQUE(business_id,actor_id,command,key_digest), UNIQUE(business_id,actor_id,id)
    );
    CREATE TABLE op.directory_command_responses (
      business_id text NOT NULL, actor_id text NOT NULL, effect_id text NOT NULL, result jsonb NOT NULL,
      PRIMARY KEY(business_id,actor_id,effect_id),
      FOREIGN KEY(business_id,actor_id,effect_id) REFERENCES op.directory_commands(business_id,actor_id,id)
    );
    CREATE TABLE op.directory_audit (id text PRIMARY KEY, business_id text NOT NULL, actor_id text NOT NULL, event text NOT NULL, subject_id text NOT NULL, caller text NOT NULL, UNIQUE (business_id,id));
    CREATE TABLE op.directory_event_outbox (id text PRIMARY KEY, business_id text NOT NULL, audit_id text NOT NULL,
      event text NOT NULL, subject_id text NOT NULL, actor_id text NOT NULL, caller text NOT NULL, schema_version integer NOT NULL,
      FOREIGN KEY (business_id,audit_id) REFERENCES op.directory_audit (business_id,id));
    GRANT SELECT, INSERT, UPDATE ON op.id_epoch_counters TO fixture_directory;
    GRANT SELECT, INSERT ON op.business_people, op.business_companies, op.business_teams, op.business_team_members,
      op.person_capacities, op.company_capacities, op.company_contacts, op.directory_commands, op.directory_command_responses TO fixture_directory;
    GRANT UPDATE (user_id) ON op.business_people TO fixture_directory;
    GRANT UPDATE (active) ON op.person_capacities, op.company_capacities TO fixture_directory;
    GRANT UPDATE (accepted_at) ON op.company_contacts TO fixture_directory;
    GRANT INSERT ON op.directory_audit, op.directory_event_outbox TO fixture_directory;
  `);
  for (const table of [
    "business_people",
    "business_companies",
    "business_teams",
    "business_team_members",
    "person_capacities",
    "company_capacities",
    "company_contacts",
    "directory_commands",
    "directory_command_responses",
    "directory_audit",
    "directory_event_outbox",
  ]) {
    await db.exec(`
      ALTER TABLE op.${table} ENABLE ROW LEVEL SECURITY;
      ALTER TABLE op.${table} FORCE ROW LEVEL SECURITY;
      CREATE POLICY fixture_scope ON op.${table} TO fixture_directory
        USING (business_id = nullif(current_setting('dailio.business_id', true), ''))
        WITH CHECK (business_id = nullif(current_setting('dailio.business_id', true), ''));
    `);
  }
  for (const table of ["directory_commands", "directory_command_responses"]) {
    await db.exec(`
      CREATE POLICY fixture_actor ON op.${table} AS RESTRICTIVE TO fixture_directory
        USING (actor_id = nullif(current_setting('dailio.actor_id', true), ''))
        WITH CHECK (actor_id = nullif(current_setting('dailio.actor_id', true), ''));
    `);
  }
  await extend?.(db);
  await pool.query("SET ROLE fixture_directory");
  return pool;
}
