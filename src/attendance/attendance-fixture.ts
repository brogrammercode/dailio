import type { PGlite } from "@electric-sql/pglite";

export async function seedAttendancePolicies(db: PGlite) {
  await db.exec(`
    CREATE TABLE op.attendance_policy_versions(id text PRIMARY KEY,business_id text,binding_kind text,binding_id text,
      revision int,priority int,rules jsonb,published_by text,effect_id text UNIQUE,
      UNIQUE(business_id,id),UNIQUE(business_id,binding_kind,binding_id,revision),
      FOREIGN KEY(business_id,published_by,effect_id) REFERENCES op.directory_commands(business_id,actor_id,id)
        DEFERRABLE INITIALLY DEFERRED);
    GRANT SELECT,INSERT ON op.attendance_policy_versions TO fixture_directory;
    ALTER TABLE op.attendance_policy_versions ENABLE ROW LEVEL SECURITY;
    ALTER TABLE op.attendance_policy_versions FORCE ROW LEVEL SECURITY;
    CREATE POLICY attendance_policy_scope ON op.attendance_policy_versions TO fixture_directory
      USING(business_id=current_setting('dailio.business_id',true))
      WITH CHECK(business_id=current_setting('dailio.business_id',true) AND published_by=current_setting('dailio.actor_id',true));
  `);
}

export async function seedAttendanceEvidence(db: PGlite) {
  await seedAttendancePolicies(db);
  await db.exec(`
    ALTER TABLE op.businesses ADD COLUMN customer_qr uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE;
    CREATE TABLE op.attendance_evidence(id text PRIMARY KEY,business_id text,person_id text,actor_id text,direction text,
      policy_id text,snapshot jsonb,confirmed boolean,qr_verified boolean,location jsonb,photo jsonb,
      photo_state text,photo_at timestamptz,expires_at timestamptz,effect_id text UNIQUE,
      UNIQUE(business_id,person_id,id),
      FOREIGN KEY(business_id,person_id) REFERENCES op.business_people(business_id,id),
      FOREIGN KEY(business_id,policy_id) REFERENCES op.attendance_policy_versions(business_id,id),
      FOREIGN KEY(business_id,actor_id,effect_id) REFERENCES op.directory_commands(business_id,actor_id,id)
        DEFERRABLE INITIALLY DEFERRED);
    GRANT SELECT,INSERT ON op.attendance_evidence TO fixture_directory;
    GRANT UPDATE (photo_state,photo_at) ON op.attendance_evidence TO fixture_directory;
    ALTER TABLE op.attendance_evidence ENABLE ROW LEVEL SECURITY;
    ALTER TABLE op.attendance_evidence FORCE ROW LEVEL SECURITY;
    CREATE POLICY attendance_evidence_scope ON op.attendance_evidence TO fixture_directory
      USING(business_id=current_setting('dailio.business_id',true) AND actor_id=current_setting('dailio.actor_id',true))
      WITH CHECK(business_id=current_setting('dailio.business_id',true) AND actor_id=current_setting('dailio.actor_id',true));
  `);
}

export async function seedAttendanceSessions(db: PGlite) {
  await seedAttendanceEvidence(db);
  await db.exec(`
    CREATE TABLE op.attendance_sessions(id text PRIMARY KEY,business_id text,person_id text,policy_id text,snapshot jsonb,
      opened_at timestamptz,opened_local_day date,closed_at timestamptz,closed_local_day date,
      UNIQUE(business_id,person_id,id), FOREIGN KEY(business_id,policy_id) REFERENCES op.attendance_policy_versions(business_id,id));
    CREATE UNIQUE INDEX fixture_one_open ON op.attendance_sessions(business_id,person_id) WHERE closed_at IS NULL;
    CREATE TABLE op.attendance_punches(id text PRIMARY KEY,business_id text,person_id text,session_id text,
      direction text,evidence_id text,recorded_at timestamptz,local_day date,actor_id text,effect_id text UNIQUE,
      UNIQUE(business_id,person_id,id),UNIQUE(business_id,evidence_id),UNIQUE(business_id,session_id,direction),
      FOREIGN KEY(business_id,person_id,session_id) REFERENCES op.attendance_sessions(business_id,person_id,id),
      FOREIGN KEY(business_id,person_id,evidence_id) REFERENCES op.attendance_evidence(business_id,person_id,id),
      FOREIGN KEY(business_id,actor_id,effect_id) REFERENCES op.directory_commands(business_id,actor_id,id)
        DEFERRABLE INITIALLY DEFERRED);
    CREATE TABLE op.attendance_punch_corrections(id text PRIMARY KEY,business_id text,person_id text,punch_id text,
      revision int,corrected_at timestamptz,local_day date,reason text,actor_id text,effect_id text UNIQUE,
      UNIQUE(business_id,punch_id,revision),
      FOREIGN KEY(business_id,person_id,punch_id) REFERENCES op.attendance_punches(business_id,person_id,id),
      FOREIGN KEY(business_id,actor_id,effect_id) REFERENCES op.directory_commands(business_id,actor_id,id)
        DEFERRABLE INITIALLY DEFERRED);
    GRANT UPDATE (closed_at,closed_local_day) ON op.attendance_sessions TO fixture_directory;
  `);
  for (const table of [
    "attendance_sessions",
    "attendance_punches",
    "attendance_punch_corrections",
  ]) {
    await db.exec(`
      GRANT SELECT,INSERT ON op.${table} TO fixture_directory;
      ALTER TABLE op.${table} ENABLE ROW LEVEL SECURITY;
      ALTER TABLE op.${table} FORCE ROW LEVEL SECURITY;
      CREATE POLICY fixture_attendance_scope ON op.${table} TO fixture_directory
        USING(business_id=current_setting('dailio.business_id',true))
        WITH CHECK(business_id=current_setting('dailio.business_id',true));
    `);
  }
}
