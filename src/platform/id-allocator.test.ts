/// <reference types="emscripten" />
import { equal, rejects } from "node:assert/strict";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { allocatePlatformId } from "./id-allocator.js";

test("the PostgreSQL allocator serializes shared calls and retains earlier epochs after restore", async (t) => {
  const database = new PGlite();
  t.after(() => database.close());
  await database.exec(`
    CREATE SCHEMA op;
    CREATE TABLE op.id_epoch_counters (
      epoch_milliseconds bigint PRIMARY KEY,
      last_sequence numeric NOT NULL
    );
  `);

  const concurrent = await Promise.all(
    Array.from({ length: 27 }, () => allocatePlatformId(database, 100n)),
  );
  equal(new Set(concurrent).size, 27);
  equal(concurrent.includes("100AA"), true);
  equal(await allocatePlatformId(database, 101n), "101A");

  const restored = new PGlite({ loadDataDir: await database.dumpDataDir() });
  t.after(() => restored.close());
  equal(await allocatePlatformId(restored, 100n), "100AB");
  equal(await allocatePlatformId(restored, 101n), "101B");

  await rejects(
    restored.transaction(async (tx) => {
      equal(await allocatePlatformId(tx, 102n), "102A");
      throw new Error("rollback synthetic record");
    }),
    /rollback synthetic record/,
  );
  equal(await allocatePlatformId(restored, 102n), "102A");
});

test("invalid epochs are rejected before touching the SQL executor", async () => {
  const executor = {
    query: async () => {
      throw new Error("unexpected query");
    },
  };
  await rejects(allocatePlatformId(executor, -1n), RangeError);
  await rejects(
    allocatePlatformId(executor, 9_223_372_036_854_775_808n),
    RangeError,
  );
});
