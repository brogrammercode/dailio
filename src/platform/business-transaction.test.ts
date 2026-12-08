import { deepStrictEqual, equal, rejects } from "node:assert/strict";
import { test } from "node:test";
import type { PoolClient, QueryResult } from "pg";
import { BusinessAccess } from "./business-access.js";
import {
  withBusinessTransaction,
  type BusinessTransaction,
} from "./business-transaction.js";

const scopeStatement =
  "SELECT set_config('dailio.business_id', $1, true), set_config('dailio.actor_id', $2, true)";

function authorize(businessId: string) {
  return BusinessAccess.authorize(
    {
      businessId,
      actorId: "1A",
      active: true,
      caller: "operator",
      effectivePermissions: new Set(["TEST"]),
    },
    businessId,
    { permission: "TEST", allowedCallers: ["operator"] },
  );
}

function fakePool(failures: ReadonlyMap<string, Error> = new Map()) {
  const queries: { statement: string; parameters?: unknown[] }[] = [];
  const releases: (Error | boolean | undefined)[] = [];
  const emptyResult: QueryResult = {
    command: "",
    rowCount: 0,
    oid: 0,
    rows: [],
    fields: [],
  };
  // pg provides callback and cursor overloads. This double supports the promise SQL path under test.
  const query = (async (statement: string, parameters?: unknown[]) => {
    queries.push(parameters ? { statement, parameters } : { statement });
    const failure = failures.get(statement);
    if (failure) throw failure;
    return emptyResult;
  }) as PoolClient["query"];

  return {
    queries,
    releases,
    async connect() {
      return {
        query,
        release: (discard?: Error | boolean) => {
          releases.push(discard);
        },
      };
    },
  };
}

test("sets parameterized transaction-local scope before repository queries and clears captured access", async () => {
  const pool = fakePool();
  const repositoryQuery =
    "SELECT id FROM business_records WHERE business_id = $1";
  const first = await withBusinessTransaction(
    pool,
    authorize("2A"),
    async (transaction) => {
      await transaction.query(repositoryQuery, [transaction.businessId]);
      return transaction;
    },
  );
  await withBusinessTransaction(pool, authorize("2B"), async (transaction) => {
    await transaction.query(repositoryQuery, [transaction.businessId]);
  });

  await rejects(first.query(repositoryQuery, ["2A"]), /transaction has ended/);
  deepStrictEqual(
    pool.queries,
    ["2A", "2B"].flatMap((businessId) => [
      { statement: "BEGIN" },
      { statement: scopeStatement, parameters: [businessId, "1A"] },
      { statement: repositoryQuery, parameters: [businessId] },
      { statement: "COMMIT" },
    ]),
  );
  deepStrictEqual(pool.releases, [false, false]);
});

test("rolls back a repository failure and discards an unusable client", async () => {
  const effectFailed = new Error("synthetic operation failure");
  const pool = fakePool(new Map([["ROLLBACK", new Error("connection lost")]]));
  await rejects(
    withBusinessTransaction(pool, authorize("2A"), async () => {
      throw effectFailed;
    }),
    { message: effectFailed.message },
  );
  deepStrictEqual(
    pool.queries.map((query) => query.statement),
    ["BEGIN", scopeStatement, "ROLLBACK"],
  );
  deepStrictEqual(pool.releases, [true]);
});

test("never calls the repository if installing Business scope fails", async () => {
  const pool = fakePool(
    new Map([[scopeStatement, new Error("scope unavailable")]]),
  );
  let entered = false;
  await rejects(
    withBusinessTransaction(
      pool,
      authorize("2A"),
      async (_transaction: BusinessTransaction) => {
        entered = true;
      },
    ),
    /scope unavailable/,
  );
  equal(entered, false);
  deepStrictEqual(
    pool.queries.map((query) => query.statement),
    ["BEGIN", scopeStatement, "ROLLBACK"],
  );
  deepStrictEqual(pool.releases, [false]);
});
