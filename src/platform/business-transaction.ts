import type { PoolClient, QueryResult, QueryResultRow } from "pg";
import type { BusinessAccess } from "./business-access.js";

export interface BusinessTransaction {
  readonly businessId: string;
  readonly actorId: string;
  query<Row extends QueryResultRow = QueryResultRow>(
    statement: string,
    parameters?: unknown[],
  ): Promise<QueryResult<Row>>;
}

type TransactionClient = Pick<PoolClient, "query" | "release">;
type TransactionPool = { connect(): Promise<TransactionClient> };

// Repositories supply trusted SQL and include transaction.businessId in scoped predicates.
export async function withBusinessTransaction<T>(
  pool: TransactionPool,
  access: BusinessAccess,
  run: (transaction: BusinessTransaction) => Promise<T>,
): Promise<T> {
  const { businessId, actorId } = access;
  const client = await pool.connect();
  let started = false;
  let active = false;
  let discard = false;

  try {
    await client.query("BEGIN");
    started = true;
    await client.query(
      "SELECT set_config('dailio.business_id', $1, true), set_config('dailio.actor_id', $2, true)",
      [businessId, actorId],
    );
    active = true;
    const result = await run({
      businessId,
      actorId,
      async query<Row extends QueryResultRow>(
        statement: string,
        parameters?: unknown[],
      ) {
        if (!active) throw new Error("Business transaction has ended");
        return client.query<Row>(statement, parameters);
      },
    });
    active = false;
    await client.query("COMMIT");
    return result;
  } catch (error) {
    active = false;
    if (started) {
      try {
        await client.query("ROLLBACK");
      } catch {
        discard = true;
      }
    } else {
      discard = true;
    }
    throw error;
  } finally {
    client.release(discard);
  }
}
