import type { PoolClient } from "pg";

type TransactionClient = Pick<PoolClient, "query" | "release">;

export interface PostgresPool {
  connect(): Promise<TransactionClient>;
}

export async function withPostgresTransaction<T>(
  pool: PostgresPool,
  run: (client: TransactionClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  let started = false;
  let discard = false;
  try {
    await client.query("BEGIN");
    started = true;
    const result = await run(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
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
