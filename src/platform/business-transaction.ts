import type { QueryResult, QueryResultRow } from "pg";
import type { BusinessAccess, CommandCaller } from "./business-access.js";
import {
  withPostgresTransaction,
  type PostgresPool,
} from "./postgres-transaction.js";

export interface BusinessTransaction {
  readonly businessId: string;
  readonly actorId: string;
  readonly caller: CommandCaller;
  query<Row extends QueryResultRow = QueryResultRow>(
    statement: string,
    parameters?: unknown[],
  ): Promise<QueryResult<Row>>;
}

// Repositories supply trusted SQL and include transaction.businessId in scoped predicates.
export async function withBusinessTransaction<T>(
  pool: PostgresPool,
  access: BusinessAccess,
  run: (transaction: BusinessTransaction) => Promise<T>,
): Promise<T> {
  return withVerifiedBusinessContext(pool, access, run);
}

// Trusted identity context establishes PostgreSQL scope only. Callers must authorize before effects.
export async function withVerifiedBusinessContext<T>(
  pool: PostgresPool,
  context: {
    readonly businessId: string;
    readonly actorId: string;
    readonly caller: CommandCaller;
  },
  run: (transaction: BusinessTransaction) => Promise<T>,
): Promise<T> {
  const { businessId, actorId, caller } = context;
  return withPostgresTransaction(pool, async (client) => {
    await client.query(
      "SELECT set_config('dailio.business_id', $1, true), set_config('dailio.actor_id', $2, true)",
      [businessId, actorId],
    );
    let active = true;
    try {
      return await run({
        businessId,
        actorId,
        caller,
        async query<Row extends QueryResultRow>(
          statement: string,
          parameters?: unknown[],
        ) {
          if (!active) throw new Error("Business transaction has ended");
          return client.query<Row>(statement, parameters);
        },
      });
    } finally {
      active = false;
    }
  });
}
