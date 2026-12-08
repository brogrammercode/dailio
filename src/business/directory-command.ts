import { createHash } from "node:crypto";
import {
  BusinessAccess,
  type BusinessAuthority,
  type BusinessCommandAccess,
} from "../platform/business-access.js";
import {
  withBusinessTransaction,
  type BusinessTransaction,
} from "../platform/business-transaction.js";
import { allocatePlatformId } from "../platform/id-allocator.js";
import type { PostgresPool } from "../platform/postgres-transaction.js";

export { auditDirectory } from "./directory-audit.js";

export class DirectoryRejected extends Error {
  constructor() {
    super("Directory command cannot be completed");
  }
}

export class DirectoryConflict extends Error {
  constructor() {
    super("Directory request conflicts with an earlier command");
  }
}

export class DirectoryAlreadyProcessed extends Error {
  constructor(readonly effectId: string) {
    super("Directory command was already processed");
  }
}

export function directoryDigest(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

// Resolve trusted authority before receiving an idempotent result. The SQL shown here
// owns directory writes only. An initial per-Business lock orders related transitions.
export function runDirectoryCommand<T extends object>(
  pool: PostgresPool,
  authority: BusinessAuthority,
  businessId: unknown,
  rule: BusinessCommandAccess,
  command: string,
  key: unknown,
  fingerprint: readonly unknown[],
  run: (tx: BusinessTransaction) => Promise<T>,
  checkCurrent?: (tx: BusinessTransaction) => Promise<void>,
): Promise<T> {
  const access = BusinessAccess.authorize(authority, businessId, rule);
  if (typeof key !== "string" || !/^[a-zA-Z0-9_-]{16,128}$/.test(key))
    throw new DirectoryRejected();
  const keyDigest = directoryDigest(key);
  const inputDigest = directoryDigest(JSON.stringify(fingerprint));
  return withBusinessTransaction(pool, access, async (tx) => {
    await tx.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [
      "op:directory:" + tx.businessId,
    ]);
    await checkCurrent?.(tx);
    return recordBusinessCommand(tx, command, keyDigest, inputDigest, () =>
      run(tx),
    );
  });
}

export async function recordBusinessCommand<T extends object>(
  tx: BusinessTransaction,
  command: string,
  keyDigest: string,
  inputDigest: string,
  run: (effectId: string) => Promise<T>,
): Promise<T> {
  const saved = (
    await tx.query<{ id: string; input_digest: string; result: T | null }>(
      `SELECT effect.id, effect.input_digest, response.result FROM op.directory_commands AS effect
       LEFT JOIN op.directory_command_responses AS response
         ON response.business_id = effect.business_id AND response.actor_id = effect.actor_id AND response.effect_id = effect.id
       WHERE effect.business_id = $1 AND effect.actor_id = $2 AND effect.command = $3 AND effect.key_digest = $4`,
      [tx.businessId, tx.actorId, command, keyDigest],
    )
  ).rows[0];
  if (saved) {
    if (saved.input_digest !== inputDigest) throw new DirectoryConflict();
    if (saved.result === null) throw new DirectoryAlreadyProcessed(saved.id);
    return saved.result;
  }

  const effectId = await allocatePlatformId(tx);
  const result = await run(effectId);
  await tx.query(
    "INSERT INTO op.directory_commands (id,business_id,actor_id,command,key_digest,input_digest) VALUES ($1,$2,$3,$4,$5,$6)",
    [effectId, tx.businessId, tx.actorId, command, keyDigest, inputDigest],
  );
  await tx.query(
    "INSERT INTO op.directory_command_responses (business_id,actor_id,effect_id,result) VALUES ($1,$2,$3,$4::jsonb)",
    [tx.businessId, tx.actorId, effectId, JSON.stringify(result)],
  );
  return result;
}
