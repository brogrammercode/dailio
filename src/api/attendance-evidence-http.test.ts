import { deepStrictEqual, equal, ok } from "node:assert/strict";
import { randomBytes } from "node:crypto";
import type { AddressInfo, Server } from "node:net";
import { test } from "node:test";
import sharp from "sharp";
import { seedAttendanceSessions } from "../attendance/attendance-fixture.js";
import { AttendanceEvidence } from "../attendance/evidence.js";
import { configurationCommands } from "../configuration/command-catalogue.js";
import { configurationFixture } from "../configuration/definition-fixture.js";
import { contentDigest } from "../media/media-content.js";
import { createApplication } from "./application.js";

test("attendance captures scoped QR and fresh location with private selfie validation", async (t) => {
  let firstQr = "";
  let otherQr = "";
  let expire = async () => {};
  let auditCounts: () => Promise<
    { event: string; count: number }[]
  > = async () => [];
  const { pool, command } = await configurationFixture(
    t,
    configurationCommands,
    async (db) => {
      await seedAttendanceSessions(db);
      const rows = (
        await db.query<{ customer_qr: string }>(
          "SELECT customer_qr FROM op.businesses ORDER BY id",
        )
      ).rows;
      firstQr = "b-" + rows[0]!.customer_qr;
      otherQr = "b-" + rows[1]!.customer_qr;
      expire = async () => {
        await db.transaction(async (tx) => {
          await tx.exec("SET LOCAL ROLE NONE");
          await tx.exec(
            "UPDATE op.attendance_evidence SET expires_at=now()-interval '1 second'",
          );
        });
      };
      auditCounts = () =>
        db.transaction(async (tx) => {
          await tx.exec("SET LOCAL ROLE NONE");
          return (
            await tx.query<{ event: string; count: number }>(
              "SELECT event,count(*)::int FROM op.directory_audit WHERE event LIKE 'attendance_%' GROUP BY event ORDER BY event",
            )
          ).rows;
        });
    },
  );
  const owner = randomBytes(32).toString("base64url");
  const staff = randomBytes(32).toString("base64url");
  const files = new Map<string, Buffer>();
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
        sessions: {
          async authenticate(value) {
            return value === owner
              ? { userId: "1A", sessionId: "8A" }
              : value === staff
                ? { userId: "1C", sessionId: "8B" }
                : undefined;
          },
        },
        evidence: new AttendanceEvidence(pool, {
          async put(key, bytes) {
            if (files.has(key)) deepStrictEqual(files.get(key), bytes);
            else files.set(key, Buffer.from(bytes));
          },
          async read() {
            throw new Error("No evidence download path");
          },
        }),
      },
    },
  );
  t.after(() => app.close());
  await app.listen(0, "127.0.0.1");
  const { port } = (app.getHttpServer() as Server).address() as AddressInfo;
  const url = (business = "2A") =>
    `http://127.0.0.1:${port}/v1/businesses/${business}/attendance/people/3A/evidence`;
  const capture = (data: object, key: string, actor = owner, business = "2A") =>
    fetch(url(business), {
      method: "POST",
      body: JSON.stringify(data),
      headers: {
        Authorization: "Bearer " + actor,
        "Content-Type": "application/json",
        "Idempotency-Key": "attendance-fixture-" + key,
      },
    });
  const jpeg = await sharp({
    create: { width: 8, height: 8, channels: 3, background: "#517594" },
  })
    .jpeg()
    .toBuffer();
  const body = {
    direction: "in",
    confirmed: true,
    qrCode: firstQr,
    location: {
      latitudeE6: 19_100_000,
      longitudeE6: 73_100_000,
      accuracyMeters: 6,
      observedAt: new Date().toISOString(),
    },
    selfie: {
      mime: "image/jpeg",
      bytes: jpeg.length,
      digest: contentDigest(jpeg),
    },
  };
  const settings = {
    scope: "business",
    expectedRevision: 0,
    rules: {
      checkIn: { all: ["confirmation", "qr", "location", "selfie"], any: [] },
      checkOut: { all: ["confirmation"], any: [] },
      location: {
        latitudeE6: 19_100_000,
        longitudeE6: 73_100_000,
        radiusMeters: 100,
        maxAccuracyMeters: 30,
        maxAgeSeconds: 45,
      },
      selfieMaxAgeSeconds: 90,
    },
  };
  equal(
    (
      await command(
        "2A",
        "attendance.policy.publish",
        "attendance-evidence-policy",
        { input: settings },
      )
    ).status,
    200,
  );
  equal((await capture(body, "staff", staff)).status, 403);
  equal((await capture(body, "other", owner, "2B")).status, 403);
  equal((await capture({ ...body, qrCode: otherQr }, "wrong-qr")).status, 422);
  equal(
    (
      await capture(
        {
          ...body,
          location: {
            ...body.location,
            observedAt: new Date(Date.now() - 60_000).toISOString(),
          },
        },
        "stale",
      )
    ).status,
    422,
  );
  equal(
    (
      await capture(
        { ...body, location: { ...body.location, latitudeE6: 20_100_000 } },
        "distant",
      )
    ).status,
    422,
  );
  equal(
    (
      await capture(
        { ...body, location: { ...body.location, accuracyMeters: 40 } },
        "inaccurate",
      )
    ).status,
    422,
  );
  equal(
    (await capture({ ...body, passed: true }, "fabricated-result")).status,
    422,
  );
  const captured = await capture(body, "one");
  equal(captured.status, 200);
  const pending = (await captured.json()) as { id: string; state: string };
  equal(pending.state, "pending");
  equal(files.size, 0);
  deepStrictEqual(await (await capture(body, "one")).json(), pending);
  equal((await capture({ ...body, selfie: undefined }, "one")).status, 409);
  const photoUrl = url() + "/" + pending.id + "/selfie";
  const put = (bytes: Buffer) =>
    fetch(photoUrl, {
      method: "PUT",
      body: Uint8Array.from(bytes),
      headers: {
        Authorization: "Bearer " + owner,
        "Content-Type": "application/octet-stream",
      },
    });
  equal((await put(Buffer.alloc(jpeg.length))).status, 422);
  const verified = await put(jpeg);
  equal(verified.status, 200);
  equal(((await verified.json()) as { state: string }).state, "ready");
  equal((await put(jpeg)).status, 200);
  equal(files.size, 2);
  deepStrictEqual(files.get("op/2A/" + pending.id + "/original.jpg"), jpeg);
  const preview = files.get("op/2A/" + pending.id + "/preview.webp");
  ok(preview);
  equal((await sharp(preview).metadata()).format, "webp");
  const status = await fetch(url() + "/" + pending.id, {
    headers: { Authorization: "Bearer " + owner },
  });
  const safe = (await status.json()) as Record<string, unknown>;
  deepStrictEqual(Object.keys(safe).sort(), [
    "expiresAt",
    "id",
    "policyId",
    "state",
  ]);
  equal(
    (
      await fetch(url() + "/" + pending.id, {
        headers: { Authorization: "Bearer " + staff },
      })
    ).status,
    403,
  );
  equal(
    (
      await fetch(url() + "/" + pending.id + "/selfie", {
        headers: { Authorization: "Bearer " + owner },
      })
    ).status,
    404,
  );
  await expire();
  equal(
    (
      (await (
        await fetch(url() + "/" + pending.id, {
          headers: { Authorization: "Bearer " + owner },
        })
      ).json()) as { state: string }
    ).state,
    "expired",
  );
  equal((await put(jpeg)).status, 409);
  deepStrictEqual(await auditCounts(), [
    { event: "attendance_evidence_captured", count: 1 },
    { event: "attendance_policy_published", count: 1 },
    { event: "attendance_selfie_verified", count: 1 },
  ]);
});
