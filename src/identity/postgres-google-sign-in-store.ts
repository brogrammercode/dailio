import type { Pool } from "pg";
import { allocatePlatformId } from "../platform/id-allocator.js";
import { withPostgresTransaction } from "../platform/postgres-transaction.js";
import type { VerifiedGoogleIdentity } from "./google-identity.js";
import type { GoogleSignInStore, SignInIntentKey } from "./google-sign-in.js";

const pendingIntent =
  "state_digest = $1 AND browser_binding_digest = $2 AND consumed_at IS NULL AND expires_at > clock_timestamp()";

// Inject an identity-role pool, independent of the Business runtime pool.
export class PostgresGoogleSignInStore implements GoogleSignInStore {
  constructor(private readonly pool: Pick<Pool, "query" | "connect">) {}

  async save(key: SignInIntentKey, nonce: string): Promise<void> {
    await this.pool.query(
      `INSERT INTO op.google_sign_in_intents (state_digest, browser_binding_digest, nonce, expires_at)
       VALUES ($1, $2, $3, clock_timestamp() + interval '10 minutes')`,
      [key.stateDigest, key.browserBindingDigest, nonce],
    );
  }

  async findPendingNonce(key: SignInIntentKey): Promise<string | undefined> {
    const result = await this.pool.query<{ nonce: string }>(
      `SELECT nonce FROM op.google_sign_in_intents WHERE ${pendingIntent}`,
      [key.stateDigest, key.browserBindingDigest],
    );
    return result.rows[0]?.nonce;
  }

  async consumeAndBind(
    key: SignInIntentKey,
    identity: VerifiedGoogleIdentity,
  ): Promise<string | undefined> {
    return withPostgresTransaction(this.pool, async (transaction) => {
      const claimed = await transaction.query(
        `UPDATE op.google_sign_in_intents SET consumed_at = clock_timestamp()
         WHERE ${pendingIntent} RETURNING state_digest`,
        [key.stateDigest, key.browserBindingDigest],
      );
      if (claimed.rowCount !== 1) return undefined;

      // Serialize initial binding for the same issuer and subject, even across different intents.
      await transaction.query(
        "SELECT pg_advisory_xact_lock(hashtextextended($1, 0))",
        [
          JSON.stringify([
            "op:google-identity",
            identity.issuer,
            identity.subject,
          ]),
        ],
      );
      const existing = await transaction.query<{ user_id: string }>(
        "SELECT user_id FROM op.google_identities WHERE issuer = $1 AND subject = $2",
        [identity.issuer, identity.subject],
      );
      if (existing.rows[0]) return existing.rows[0].user_id;

      const userId = await allocatePlatformId(transaction);
      await transaction.query("INSERT INTO op.users (id) VALUES ($1)", [
        userId,
      ]);
      await transaction.query(
        "INSERT INTO op.google_identities (issuer, subject, user_id) VALUES ($1, $2, $3)",
        [identity.issuer, identity.subject, userId],
      );
      return userId;
    });
  }
}
