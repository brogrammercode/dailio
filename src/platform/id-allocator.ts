import { formatPlatformId } from "./platform-id.js";

export interface SqlExecutor {
  query<Row extends Record<string, unknown>>(
    statement: string,
    parameters: unknown[],
  ): Promise<{ rows: Row[] }>;
}

const maxEpoch = 9_223_372_036_854_775_807n;

/** Reserve an ID in the same transaction as the record that uses it. */
export async function allocatePlatformId(
  sql: SqlExecutor,
  epochMilliseconds: bigint = BigInt(Date.now()),
): Promise<string> {
  if (epochMilliseconds < 0n || epochMilliseconds > maxEpoch) {
    throw new RangeError("Platform ID epoch is out of range");
  }
  const result = await sql.query<{ last_sequence: string }>(
    `INSERT INTO op.id_epoch_counters AS counter (epoch_milliseconds, last_sequence)
     VALUES ($1, 1)
     ON CONFLICT (epoch_milliseconds) DO UPDATE
     SET last_sequence = counter.last_sequence + 1
     RETURNING last_sequence::text AS last_sequence`,
    [epochMilliseconds.toString()],
  );

  const sequence = result.rows[0]?.last_sequence;
  if (typeof sequence !== "string" || !/^[1-9][0-9]*$/.test(sequence)) {
    throw new Error("Invalid platform ID counter result");
  }

  return formatPlatformId(epochMilliseconds, BigInt(sequence));
}
