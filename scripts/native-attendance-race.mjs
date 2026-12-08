import assert from "node:assert/strict";
import { publishAttendancePolicy } from "../dist/attendance/attendance-policy.js";
import { AttendanceEvidence } from "../dist/attendance/evidence.js";
import { AttendanceSessions } from "../dist/attendance/sessions.js";
import { ProtectedCommands } from "../dist/platform/protected-commands.js";

export async function attendancePunchRace(
  admin,
  one,
  two,
  barrierPool,
  waitForLock,
) {
  // This schema is test-only and belongs to the disposable native cluster.
  await admin.query(`
    CREATE TABLE op.staff_roles(id text,business_id text,archived_at timestamptz);
    CREATE TABLE op.staff_role_assignments(person_id text,role_id text,business_id text,revoked_at timestamptz);
    CREATE TABLE op.team_role_assignments(team_id text,role_id text,business_id text,revoked_at timestamptz);
    CREATE TABLE op.business_team_members(team_id text,person_id text,business_id text);
    GRANT SELECT ON op.staff_roles,op.staff_role_assignments,op.team_role_assignments,op.business_team_members TO fixture_runtime;
    INSERT INTO op.business_people(id,business_id,user_id) VALUES('32A','2A','1Q');
    CREATE TABLE op.attendance_policy_versions(id text PRIMARY KEY,business_id text,binding_kind text,binding_id text,
      revision int,priority int,rules jsonb,published_by text,effect_id text UNIQUE,UNIQUE(business_id,binding_kind,binding_id,revision));
    CREATE TABLE op.attendance_evidence(id text PRIMARY KEY,business_id text,person_id text,actor_id text,direction text,
      policy_id text,snapshot jsonb,confirmed boolean,qr_verified boolean,location jsonb,photo jsonb,
      photo_state text,photo_at timestamptz,expires_at timestamptz,effect_id text UNIQUE);
    CREATE TABLE op.attendance_sessions(id text PRIMARY KEY,business_id text,person_id text,policy_id text,snapshot jsonb,
      opened_at timestamptz,opened_local_day date,closed_at timestamptz,closed_local_day date);
    CREATE UNIQUE INDEX fixture_attendance_open ON op.attendance_sessions(business_id,person_id) WHERE closed_at IS NULL;
    CREATE TABLE op.attendance_punches(id text PRIMARY KEY,business_id text,person_id text,session_id text,
      direction text,evidence_id text,recorded_at timestamptz,local_day date,actor_id text,effect_id text UNIQUE,
      UNIQUE(business_id,evidence_id),UNIQUE(business_id,session_id,direction));
    GRANT SELECT,INSERT ON op.attendance_policy_versions,op.attendance_evidence,op.attendance_sessions,op.attendance_punches TO fixture_runtime;
    GRANT UPDATE(photo_state,photo_at) ON op.attendance_evidence TO fixture_runtime;
    GRANT UPDATE(closed_at,closed_local_day) ON op.attendance_sessions TO fixture_runtime;
    DO $scope$
    DECLARE t text;
    BEGIN
      FOREACH t IN ARRAY ARRAY['attendance_policy_versions','attendance_evidence','attendance_sessions','attendance_punches'] LOOP
        EXECUTE format('ALTER TABLE op.%I ENABLE ROW LEVEL SECURITY',t);
        EXECUTE format('ALTER TABLE op.%I FORCE ROW LEVEL SECURITY',t);
        EXECUTE format('CREATE POLICY fixture_attendance ON op.%I TO fixture_runtime
          USING (business_id=current_setting(''dailio.business_id'',true))
          WITH CHECK (business_id=current_setting(''dailio.business_id'',true))',t);
      END LOOP;
    END
    $scope$;
  `);
  const actor = "1Q";
  const business = "2A";
  const person = "32A";
  const commands = new ProtectedCommands(one, [publishAttendancePolicy]);
  await commands.dispatch(
    { userId: actor, caller: "operator", active: true },
    business,
    "attendance.policy.publish@1",
    "native-punch-policy",
    {
      input: {
        scope: "business",
        expectedRevision: 0,
        rules: {
          checkIn: { all: ["confirmation"], any: [] },
          checkOut: { all: ["confirmation"], any: [] },
        },
      },
    },
  );
  const rejectStorage = async () => {
    throw new Error("No media expected in confirmation test");
  };
  const evidence = new AttendanceEvidence(one, {
    put: rejectStorage,
    read: rejectStorage,
  });
  const first = new AttendanceSessions(one);
  const second = new AttendanceSessions(two);
  const proof = await evidence.capture(
    actor,
    business,
    person,
    "native-in-evidence",
    { direction: "in", confirmed: true },
  );
  async function race(keyA, keyB, input) {
    const barrier = await barrierPool.connect();
    let attempts;
    try {
      await barrier.query("BEGIN");
      await barrier.query(
        "SELECT pg_advisory_xact_lock(hashtextextended($1,0))",
        ["op:attendance:" + business + ":" + person],
      );
      attempts = Promise.allSettled([
        first.punch(actor, business, person, keyA, input),
        second.punch(actor, business, person, keyB, input),
      ]);
      await waitForLock(admin, ["fixture-worker-one", "fixture-worker-two"]);
    } finally {
      await barrier.query("COMMIT");
      barrier.release();
    }
    return attempts;
  }
  const started = await race("native-clock-in-key", "native-clock-in-key", {
    direction: "in",
    confirmed: true,
    evidenceId: proof.id,
  });
  assert.equal(started[0].status, "fulfilled");
  assert.deepEqual(started[0], started[1]);
  const sessionId = started[0].value.sessionId;
  const out = await evidence.capture(
    actor,
    business,
    person,
    "native-out-evidence",
    { direction: "out", confirmed: true },
  );
  const ended = await race("native-clock-out-one", "native-clock-out-two", {
    direction: "out",
    confirmed: true,
    evidenceId: out.id,
    sessionId,
  });
  assert.equal(ended.filter(({ status }) => status === "fulfilled").length, 1);
  assert.equal(
    ended.find(({ status }) => status === "rejected").reason.code,
    "ATTENDANCE_SESSION_CHANGED",
  );
  assert.deepEqual(
    (
      await admin.query(`SELECT
    (SELECT count(*)::int FROM op.attendance_sessions WHERE closed_at IS NOT NULL) AS closed,
    (SELECT count(*)::int FROM op.attendance_punches) AS punches,
    (SELECT count(*)::int FROM op.directory_audit WHERE event IN ('attendance_clocked_in','attendance_clocked_out')) AS audits`)
    ).rows[0],
    { closed: 1, punches: 2, audits: 2 },
  );
  console.log(
    "PASS P4-04: independent attendance clients share a clock-in receipt and close once",
  );
}
