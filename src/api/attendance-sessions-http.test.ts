import { deepStrictEqual, equal, notEqual } from "node:assert/strict";
import { randomBytes } from "node:crypto";
import type { AddressInfo, Server } from "node:net";
import { test } from "node:test";
import { seedAttendanceSessions } from "../attendance/attendance-fixture.js";
import { AttendanceEvidence } from "../attendance/evidence.js";
import { AttendanceSessions } from "../attendance/sessions.js";
import { configurationCommands } from "../configuration/command-catalogue.js";
import { configurationFixture } from "../configuration/definition-fixture.js";
import { createApplication } from "./application.js";

test("attendance uses one open session, server clocks, pinned overnight policy and append-only corrections", async (t) => {
  let overnight = async () => "";
  let inspect = async () => ({});
  const { pool, command } = await configurationFixture(
    t,
    configurationCommands,
    async (db) => {
      await seedAttendanceSessions(db);
      overnight = () =>
        db.transaction(async (tx) => {
          await tx.exec("SET LOCAL ROLE NONE");
          await tx.exec(`
        UPDATE op.attendance_sessions SET opened_at=now()-interval '36 hours',
          opened_local_day=((now()-interval '36 hours') AT TIME ZONE 'Asia/Kolkata')::date;
        UPDATE op.attendance_punches SET recorded_at=(SELECT opened_at FROM op.attendance_sessions),
          local_day=(SELECT opened_local_day FROM op.attendance_sessions) WHERE direction='in';
        UPDATE op.businesses SET timezone='America/New_York' WHERE id='2A';
      `);
          return (
            await tx.query<{ day: string }>(
              "SELECT opened_local_day::text AS day FROM op.attendance_sessions",
            )
          ).rows[0]!.day;
        });
      inspect = () =>
        db.transaction(async (tx) => {
          await tx.exec("SET LOCAL ROLE NONE");
          return (
            await tx.query(`SELECT
        (SELECT count(*)::int FROM op.attendance_sessions) AS sessions,
        (SELECT count(*)::int FROM op.attendance_punches) AS punches,
        (SELECT count(*)::int FROM op.attendance_punch_corrections) AS corrections,
        (SELECT count(*)::int FROM op.directory_audit WHERE event='attendance_punch_corrected') AS audit,
        (SELECT reason FROM op.attendance_punch_corrections LIMIT 1) AS reason,
        (SELECT corrected_at<>(SELECT recorded_at FROM op.attendance_punches WHERE direction='out') FROM op.attendance_punch_corrections LIMIT 1) AS original_preserved
      `)
          ).rows[0] as object;
        });
    },
  );
  const owner = randomBytes(32).toString("base64url");
  const staff = randomBytes(32).toString("base64url");
  const sessions = {
    async authenticate(token: unknown) {
      return token === owner
        ? { userId: "1A", sessionId: "11A" }
        : token === staff
          ? { userId: "1C", sessionId: "11B" }
          : undefined;
    },
  };
  const app = await createApplication(
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    {
      attendanceEvidence: {
        sessions,
        evidence: new AttendanceEvidence(pool, {
          async put() {
            throw new Error("No images expected");
          },
          async read() {
            throw new Error("No images expected");
          },
        }),
      },
      attendanceSessions: {
        sessions,
        attendance: new AttendanceSessions(pool),
      },
    },
  );
  t.after(() => app.close());
  await app.listen(0, "127.0.0.1");
  const { port } = (app.getHttpServer() as Server).address() as AddressInfo;
  const url = (business = "2A") =>
    `http://127.0.0.1:${port}/v1/businesses/${business}/attendance/people/3A`;
  const post = (
    path: string,
    key: string,
    input: object,
    actor = owner,
    business = "2A",
  ) =>
    fetch(url(business) + path, {
      method: "POST",
      body: JSON.stringify(input),
      headers: {
        Authorization: "Bearer " + actor,
        "Content-Type": "application/json",
        "Idempotency-Key": "punch-test-" + key,
      },
    });
  const publish = (revision: number, out: "confirmation" | "qr") =>
    command(
      "2A",
      "attendance.policy.publish",
      "punch-session-policy-" + revision,
      {
        input: {
          scope: "business",
          expectedRevision: revision,
          rules: {
            checkIn: { all: ["confirmation"], any: [] },
            checkOut: { all: [out], any: [] },
          },
        },
      },
    );
  const initial = await publish(0, "confirmation");
  equal(initial.status, 200);
  const initialPolicy = ((await initial.json()) as { id: string }).id;
  const inEvidence = await post("/evidence", "proof-in", {
    direction: "in",
    confirmed: true,
  });
  equal(inEvidence.status, 200);
  const proof = ((await inEvidence.json()) as { id: string }).id;
  const input = { direction: "in", evidenceId: proof, confirmed: true };
  equal((await post("/punches", "foreign", input, owner, "2B")).status, 403);
  equal((await post("/punches", "staff-denied", input, staff)).status, 403);
  equal(
    (
      await post("/punches", "fabricated", {
        ...input,
        recordedAt: new Date().toISOString(),
      })
    ).status,
    422,
  );
  const inRequests = await Promise.all([
    post("/punches", "clock-in", input),
    post("/punches", "clock-in", input),
  ]);
  const firstIn = (await inRequests[0]!.json()) as {
    id: string;
    sessionId: string;
    state: string;
    policyId: string;
  };
  equal(inRequests[0]!.status, 200);
  equal(firstIn.state, "open");
  equal(firstIn.policyId, initialPolicy);
  deepStrictEqual(await inRequests[1]!.json(), firstIn);
  equal((await post("/punches", "different-key", input)).status, 409);
  const day = await overnight();
  equal((await publish(1, "qr")).status, 200);
  const outEvidence = await post("/evidence", "proof-out", {
    direction: "out",
    confirmed: true,
  });
  equal(outEvidence.status, 200);
  const outProof = (await outEvidence.json()) as {
    id: string;
    policyId: string;
    state: string;
  };
  equal(outProof.policyId, initialPolicy);
  equal(outProof.state, "ready");
  const outInput = {
    direction: "out",
    evidenceId: outProof.id,
    sessionId: firstIn.sessionId,
    confirmed: true,
  };
  equal(
    (await post("/punches", "wrong-session", { ...outInput, sessionId: "42Z" }))
      .status,
    409,
  );
  const outRequests = await Promise.all([
    post("/punches", "clock-out", outInput),
    post("/punches", "clock-out", outInput),
  ]);
  const closed = (await outRequests[0]!.json()) as {
    id: string;
    sessionId: string;
    state: string;
    localDay: string;
    recordedAt: string;
  };
  equal(outRequests[0]!.status, 200);
  deepStrictEqual(await outRequests[1]!.json(), closed);
  equal(closed.sessionId, firstIn.sessionId);
  equal(closed.state, "closed");
  notEqual(closed.localDay, day);
  equal((await post("/punches", "reused-proof", input)).status, 409);
  const current = await fetch(url() + "/session", {
    headers: { Authorization: "Bearer " + owner },
  });
  deepStrictEqual(await current.json(), { state: "closed" });
  const correction = {
    punchId: closed.id,
    expectedRevision: 0,
    correctedAt: new Date(Date.parse(closed.recordedAt) - 60_000).toISOString(),
    reason: "Verified end-time correction",
  };
  equal(
    (
      await post("/corrections", "invalid-order", {
        ...correction,
        correctedAt: "2000-01-01T00:00:00Z",
      })
    ).status,
    422,
  );
  equal(
    (await post("/corrections", "staff-denied", correction, staff)).status,
    403,
  );
  const fixed = await post("/corrections", "correction", correction);
  equal(fixed.status, 200);
  deepStrictEqual(
    await (await post("/corrections", "correction", correction)).json(),
    await fixed.json(),
  );
  equal((await post("/corrections", "stale-revision", correction)).status, 412);
  deepStrictEqual(await inspect(), {
    sessions: 1,
    punches: 2,
    corrections: 1,
    audit: 1,
    reason: correction.reason,
    original_preserved: true,
  });
});
