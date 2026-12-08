import { workflowTaskRace } from "./native-workflow-task-race.mjs";
import { attendancePunchRace } from "./native-attendance-race.mjs";
import { workflowWaitRace } from "./native-workflow-wait-race.mjs";
import { publicationRace } from "./native-publication-race.mjs";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { promisify } from "node:util";
import pg from "pg";
import {
  BusinessOwnership,
  ownershipPermissions,
} from "../dist/business/ownership.js";
import { allocatePlatformId } from "../dist/platform/id-allocator.js";
import { WorkQueue, queuePermissions } from "../dist/workflow/work-queue.js";

const fixtureName = "op_native_fixture";
const runFile = promisify(execFile);
const pgBin = process.env.OP_NATIVE_PG_BIN;
if (!pgBin)
  throw new Error(
    "Set OP_NATIVE_PG_BIN to a directory containing initdb and pg_ctl.",
  );
const base = await realpath(tmpdir());
const root = await mkdtemp(path.join(base, "dailio-native-fixture-"));
const cluster = path.join(root, "cluster");
const log = path.join(root, "fixture.log");
const passwordFile = path.join(root, "fixture-password");
const adminPassword = randomBytes(32).toString("base64url");
const runtimePassword = randomBytes(32).toString("base64url");
const port = await loopbackPort();
const pools = [];
let started = false;
const env = Object.fromEntries(
  Object.entries(process.env).filter(([name]) => !/^PG/i.test(name)),
);

function native(program, args) {
  const filename = path.join(
    path.resolve(pgBin),
    program + (process.platform === "win32" ? ".exe" : ""),
  );
  return runFile(filename, args, { env, windowsHide: true, timeout: 45_000 });
}
function pool(user, password, database, application_name) {
  const value = new pg.Pool({
    host: "127.0.0.1",
    user,
    password,
    database,
    application_name,
    port,
    ssl: false,
    max: 1,
    connectionTimeoutMillis: 5000,
    statement_timeout: 10000,
  });
  pools.push(value);
  return value;
}
async function closePools() {
  const active = pools.splice(0);
  await Promise.all(active.map((value) => value.end()));
}
async function start() {
  await native("pg_ctl", [
    "-D",
    cluster,
    "-l",
    log,
    "-o",
    `-h 127.0.0.1 -p ${port}`,
    "-w",
    "start",
  ]);
  started = true;
}
async function stop() {
  await native("pg_ctl", ["-D", cluster, "-m", "fast", "-w", "stop"]);
  started = false;
}
async function loopbackPort() {
  const socket = createServer();
  return new Promise((resolve, reject) => {
    socket.once("error", reject);
    socket.listen(0, "127.0.0.1", () => {
      const { port } = socket.address();
      socket.close((error) => (error ? reject(error) : resolve(port)));
    });
  });
}
async function waitForLock(admin, names) {
  for (let attempt = 0; attempt < 80; attempt++) {
    const result = await admin.query(
      `SELECT count(*)::int AS total FROM pg_stat_activity
      WHERE application_name = ANY($1::text[]) AND wait_event_type = 'Lock'`,
      [names],
    );
    if (result.rows[0].total === names.length) return;
    await sleep(50);
  }
  throw new Error(
    "Independent PostgreSQL clients did not enter the expected lock contention.",
  );
}
function authority(actorId, businessId, permission, caller = "operator") {
  return {
    actorId,
    businessId,
    caller,
    active: true,
    effectivePermissions: new Set([permission]),
  };
}

try {
  await writeFile(passwordFile, adminPassword + "\n", { mode: 0o600 });
  await native("initdb", [
    "-D",
    cluster,
    "-U",
    "fixture_admin",
    "-A",
    "scram-sha-256",
    "--locale=C",
    "--encoding=UTF8",
    "--pwfile=" + passwordFile,
    "--no-instructions",
  ]);
  await rm(passwordFile);
  await start();
  const bootstrap = pool(
    "fixture_admin",
    adminPassword,
    "postgres",
    "fixture-bootstrap",
  );
  await bootstrap.query(`CREATE DATABASE ${fixtureName}`);
  const admin = pool(
    "fixture_admin",
    adminPassword,
    fixtureName,
    "fixture-monitor",
  );
  assert.equal(
    (await admin.query("SELECT current_database() AS name")).rows[0].name,
    fixtureName,
  );
  await admin.query(
    `CREATE ROLE fixture_runtime LOGIN NOSUPERUSER NOBYPASSRLS PASSWORD '${runtimePassword}'`,
  );
  await admin.query(
    await readFile(
      new URL("./native-race-fixture.sql", import.meta.url),
      "utf8",
    ),
  );
  const one = pool(
    "fixture_runtime",
    runtimePassword,
    fixtureName,
    "fixture-worker-one",
  );
  const two = pool(
    "fixture_runtime",
    runtimePassword,
    fixtureName,
    "fixture-worker-two",
  );
  const firstClient = await one.connect();
  try {
    await firstClient.query("BEGIN");
    assert.equal(await allocatePlatformId(firstClient, 100n), "100A");
    const second = allocatePlatformId(two, 100n);
    void second.catch(() => {});
    try {
      await waitForLock(admin, ["fixture-worker-two"]);
    } finally {
      await firstClient.query("COMMIT");
    }
    assert.equal(await second, "100B");
  } finally {
    firstClient.release();
  }
  assert.equal(await allocatePlatformId(one, 101n), "101A");
  console.log(
    "PASS P2-08: independent clients contend on the same persisted epoch",
  );

  const key = randomBytes(32);
  const firstOwner = new BusinessOwnership(one, key, 600);
  const secondOwner = new BusinessOwnership(two, key, 600);
  const barrierPool = pool(
    "fixture_admin",
    adminPassword,
    fixtureName,
    "fixture-barrier",
  );
  const barrier = await barrierPool.connect();
  try {
    await barrier.query("BEGIN");
    await barrier.query(
      "SELECT pg_advisory_xact_lock(hashtextextended($1,0))",
      ["op:directory:2A"],
    );
    const race = Promise.allSettled([
      firstOwner.relinquish(
        authority("1A", "2A", ownershipPermissions.manage),
        "2A",
        "native-owner-removal-a",
      ),
      secondOwner.relinquish(
        authority("1B", "2A", ownershipPermissions.manage),
        "2A",
        "native-owner-removal-b",
      ),
    ]);
    try {
      await waitForLock(admin, ["fixture-worker-one", "fixture-worker-two"]);
    } finally {
      await barrier.query("COMMIT");
    }
    assert.equal(
      (await race).filter((result) => result.status === "fulfilled").length,
      1,
    );
    assert.equal(
      (
        await admin.query(
          "SELECT user_id FROM op.business_owners WHERE business_id='2A' AND revoked_at IS NULL",
        )
      ).rowCount,
      1,
    );
    assert.equal(
      (await admin.query("SELECT id FROM op.ownership_security_outbox"))
        .rowCount,
      1,
    );
  } finally {
    barrier.release();
  }
  console.log(
    "PASS P2-14: two independent removal transactions preserve the last active owner",
  );

  const queueOne = new WorkQueue(one, 300);
  const queueTwo = new WorkQueue(two, 300);
  const enqueuer = authority("1A", "2A", queuePermissions.enqueue);
  const workerOne = authority("1A", "2A", queuePermissions.claim, "workflow");
  const workerTwo = authority("1B", "2A", queuePermissions.claim, "workflow");
  const older = await queueOne.enqueue(enqueuer, "2A", {
    runId: "3A",
    occurrenceKey: "older",
    dueAt: new Date("2000-01-01"),
  });
  const newer = await queueOne.enqueue(enqueuer, "2A", {
    runId: "3A",
    occurrenceKey: "newer",
    dueAt: new Date("2000-01-02"),
  });
  const lock = await barrierPool.connect();
  try {
    await lock.query("BEGIN");
    await lock.query(
      "SELECT id FROM op.workflow_jobs WHERE id = $1 FOR UPDATE",
      [older.id],
    );
    const skipped = await queueTwo.claim(workerTwo, "2A");
    assert.equal(skipped?.id, newer.id);
    await lock.query("COMMIT");
  } finally {
    lock.release();
  }
  const claim = await queueOne.claim(workerOne, "2A");
  assert.equal(claim?.id, older.id);
  await admin.query(
    "UPDATE op.workflow_jobs SET lease_until = clock_timestamp() - interval '1 second' WHERE id = $1",
    [older.id],
  );
  const [heartbeat, reclaimed] = await Promise.all([
    queueOne.heartbeat(workerOne, "2A", claim),
    queueTwo.claim(workerTwo, "2A"),
  ]);
  assert.equal(heartbeat, false);
  assert.equal(reclaimed?.id, older.id);
  assert.notEqual(reclaimed?.attempt, claim.attempt);
  assert.equal(
    await queueOne.finish(workerOne, "2A", claim, "completed"),
    false,
  );
  assert.equal(
    await queueTwo.finish(workerTwo, "2A", reclaimed, "needs_review"),
    true,
  );
  console.log(
    "PASS P2-19: independent SKIP LOCKED claims, expiry race and stale acknowledgement",
  );

  const unrelated = pool(
    "fixture_runtime",
    runtimePassword,
    fixtureName,
    "fixture-worker-three",
  );
  await publicationRace(admin, one, two, unrelated, waitForLock);
  await workflowTaskRace(admin, one, two, barrierPool, waitForLock);
  await workflowWaitRace(admin, one, two, waitForLock);
  await attendancePunchRace(admin, one, two, barrierPool, waitForLock);

  await closePools();
  await stop();
  await start();
  const reopened = pool(
    "fixture_runtime",
    runtimePassword,
    fixtureName,
    "fixture-reopened",
  );
  assert.equal(await allocatePlatformId(reopened, 100n), "100C");
  console.log(
    "PASS P2-08: an earlier epoch retains its sequence after native PostgreSQL restart",
  );
} finally {
  await closePools();
  if (started) await stop();
  if (
    path.dirname(root) !== base ||
    !path.basename(root).startsWith("dailio-native-fixture-")
  ) {
    throw new Error(
      "Refusing cleanup outside the verified disposable fixture path.",
    );
  }
  await rm(root, { recursive: true, force: true });
}
