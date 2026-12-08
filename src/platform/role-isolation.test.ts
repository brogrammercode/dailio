/// <reference types="emscripten" />
import { deepStrictEqual, rejects } from "node:assert/strict";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { createPgConfig } from "@electric-sql/pglite/node-postgres";
import { Pool } from "pg";
import { BusinessAccess } from "./business-access.js";
import { withBusinessTransaction } from "./business-transaction.js";

test("a non-owner runtime role fails closed and cannot write across Business scopes", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  // In-memory fixture only. It has no connection string and applies no OP schema file.
  await db.exec(`
    CREATE ROLE fixture_runtime NOLOGIN NOSUPERUSER NOBYPASSRLS;
    CREATE TABLE fixture_business_records (
      business_id text NOT NULL,
      id text NOT NULL,
      PRIMARY KEY (business_id, id)
    );
    INSERT INTO fixture_business_records VALUES ('2A','3A'), ('2B','3B');
    ALTER TABLE fixture_business_records ENABLE ROW LEVEL SECURITY;
    ALTER TABLE fixture_business_records FORCE ROW LEVEL SECURITY;
    GRANT SELECT, INSERT ON fixture_business_records TO fixture_runtime;
    CREATE POLICY fixture_scope ON fixture_business_records TO fixture_runtime
      USING (business_id = nullif(current_setting('dailio.business_id', true), ''))
      WITH CHECK (business_id = nullif(current_setting('dailio.business_id', true), ''));
    SET ROLE fixture_runtime;
  `);

  const all = () =>
    db.query("SELECT id FROM fixture_business_records ORDER BY id");
  deepStrictEqual((await all()).rows, []);
  await db.transaction(async (tx) => {
    await tx.query("SELECT set_config('dailio.business_id', $1, true)", ["2A"]);
    deepStrictEqual(
      (await tx.query("SELECT id FROM fixture_business_records")).rows,
      [{ id: "3A" }],
    );
    deepStrictEqual(
      (
        await tx.query(
          "SELECT id FROM fixture_business_records WHERE business_id = $1",
          ["2B"],
        )
      ).rows,
      [],
    );
  });
  deepStrictEqual((await all()).rows, []);
  await db.transaction(async (tx) => {
    await tx.query("SELECT set_config('dailio.business_id', $1, true)", ["2B"]);
    deepStrictEqual(
      (await tx.query("SELECT id FROM fixture_business_records")).rows,
      [{ id: "3B" }],
    );
  });

  await rejects(
    db.transaction(async (tx) => {
      await tx.query("SELECT set_config('dailio.business_id', $1, true)", [
        "2A",
      ]);
      await tx.query("INSERT INTO fixture_business_records VALUES ($1, $2)", [
        "2B",
        "4A",
      ]);
    }),
    { code: "42501" },
  );
  await rejects(db.query("TRUNCATE fixture_business_records"), {
    code: "42501",
  });
  deepStrictEqual((await all()).rows, []);
});

test("scoped foreign keys reject linking a Team to a person in a different Business", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    CREATE ROLE fixture_directory_runtime NOLOGIN NOSUPERUSER NOBYPASSRLS;
    CREATE TABLE fixture_people (business_id text NOT NULL, id text NOT NULL, PRIMARY KEY (business_id, id));
    CREATE TABLE fixture_teams (business_id text NOT NULL, id text NOT NULL, PRIMARY KEY (business_id, id));
    CREATE TABLE fixture_members (
      business_id text NOT NULL,
      team_id text NOT NULL,
      person_id text NOT NULL,
      PRIMARY KEY (business_id, team_id, person_id),
      FOREIGN KEY (business_id, team_id) REFERENCES fixture_teams(business_id, id),
      FOREIGN KEY (business_id, person_id) REFERENCES fixture_people(business_id, id)
    );
    INSERT INTO fixture_teams VALUES ('2A','3A'), ('2B','3B');
    INSERT INTO fixture_people VALUES ('2A','4A'), ('2B','4B');
    ALTER TABLE fixture_members ENABLE ROW LEVEL SECURITY;
    ALTER TABLE fixture_members FORCE ROW LEVEL SECURITY;
    GRANT SELECT, INSERT ON fixture_members TO fixture_directory_runtime;
    CREATE POLICY fixture_scope ON fixture_members TO fixture_directory_runtime
      USING (business_id = nullif(current_setting('dailio.business_id', true), ''))
      WITH CHECK (business_id = nullif(current_setting('dailio.business_id', true), ''));
    SET ROLE fixture_directory_runtime;
  `);
  await db.transaction(async (tx) => {
    await tx.query("SELECT set_config('dailio.business_id', $1, true)", ["2A"]);
    await tx.query("INSERT INTO fixture_members VALUES ($1, $2, $3)", [
      "2A",
      "3A",
      "4A",
    ]);
    deepStrictEqual(
      (
        await tx.query(
          "SELECT person_id FROM fixture_members WHERE business_id = $1",
          ["2A"],
        )
      ).rows,
      [{ person_id: "4A" }],
    );
  });
  await rejects(
    db.transaction(async (tx) => {
      await tx.query("SELECT set_config('dailio.business_id', $1, true)", [
        "2A",
      ]);
      await tx.query("INSERT INTO fixture_members VALUES ($1, $2, $3)", [
        "2A",
        "3A",
        "4B",
      ]);
    }),
    { code: "23503" },
  );
  await rejects(db.query("SELECT id FROM fixture_people"), { code: "42501" });
});

test("the real pg pool resets Business scope between requests sharing one connection", async (t) => {
  const db = new PGlite();
  const pool = new Pool({ ...createPgConfig(db), max: 1 });
  t.after(async () => {
    await pool.end();
    await db.close();
  });
  await db.exec(`
    CREATE ROLE fixture_pool_runtime NOLOGIN NOSUPERUSER NOBYPASSRLS;
    CREATE TABLE fixture_pool_records (business_id text NOT NULL, id text NOT NULL);
    INSERT INTO fixture_pool_records VALUES ('2A','3A'), ('2B','3B');
    ALTER TABLE fixture_pool_records ENABLE ROW LEVEL SECURITY;
    ALTER TABLE fixture_pool_records FORCE ROW LEVEL SECURITY;
    GRANT SELECT ON fixture_pool_records TO fixture_pool_runtime;
    CREATE POLICY fixture_scope ON fixture_pool_records TO fixture_pool_runtime
      USING (business_id = nullif(current_setting('dailio.business_id', true), ''));
  `);
  await pool.query("SET ROLE fixture_pool_runtime");
  for (const [businessId, expected] of [
    ["2A", "3A"],
    ["2B", "3B"],
  ] as const) {
    const authority = BusinessAccess.authorize(
      {
        actorId: "1A",
        businessId,
        active: true,
        caller: "operator",
        effectivePermissions: new Set(["records.read"]),
      },
      businessId,
      { permission: "records.read", allowedCallers: ["operator"] },
    );
    await withBusinessTransaction(pool, authority, async (tx) => {
      deepStrictEqual(
        (await tx.query("SELECT id FROM fixture_pool_records")).rows,
        [{ id: expected }],
      );
      const foreign = businessId === "2A" ? "2B" : "2A";
      deepStrictEqual(
        (
          await tx.query(
            "SELECT id FROM fixture_pool_records WHERE business_id = $1",
            [foreign],
          )
        ).rows,
        [],
      );
    });
    deepStrictEqual(
      (await pool.query("SELECT id FROM fixture_pool_records")).rows,
      [],
    );
  }
});
