import { createHash, randomBytes } from "node:crypto";
import type { Pool } from "pg";
import { allocatePlatformId } from "../platform/id-allocator.js";
import { isPlatformId } from "../platform/platform-id.js";
import { withPostgresTransaction } from "../platform/postgres-transaction.js";

interface SessionTokens {
  readonly sessionId: string;
  readonly accessToken: string;
  readonly refreshToken: string;
}

interface SessionDurations {
  readonly accessSeconds: number;
  readonly sessionSeconds: number;
}

function tokenDigest(token: unknown): string | undefined {
  if (
    typeof token !== "string" ||
    token.length !== 43 ||
    !/^[A-Za-z0-9_-]+$/.test(token)
  )
    return;
  return createHash("sha256").update(token).digest("hex");
}

function newToken() {
  const raw = randomBytes(32).toString("base64url");
  return { raw, digest: createHash("sha256").update(raw).digest("hex") };
}

const lockUser =
  "SELECT pg_advisory_xact_lock(hashtextextended('op:sessions:' || $1, 0))";

/** Uses a narrowly privileged global identity pool. No Business authority is implied. */
export class ApplicationSessions {
  private readonly durations: SessionDurations;

  constructor(
    private readonly pool: Pick<Pool, "query" | "connect">,
    durations: SessionDurations,
  ) {
    if (
      !Number.isSafeInteger(durations.accessSeconds) ||
      !Number.isSafeInteger(durations.sessionSeconds) ||
      durations.accessSeconds <= 0 ||
      durations.sessionSeconds <= durations.accessSeconds ||
      durations.sessionSeconds > 2_147_483_647
    )
      throw new RangeError("Invalid session duration configuration");
    this.durations = { ...durations };
  }

  async issue(userId: string, emailProof?: string): Promise<SessionTokens> {
    if (!isPlatformId(userId))
      throw new TypeError("Invalid verified user identifier");
    if (emailProof !== undefined && !/^[a-f0-9]{64}$/.test(emailProof))
      throw new TypeError("Invalid verified email proof");
    const access = newToken();
    const refresh = newToken();
    return withPostgresTransaction(this.pool, async (tx) => {
      await tx.query(lockUser, [userId]);
      const sessionId = await allocatePlatformId(tx);
      await tx.query(
        `INSERT INTO op.sessions (id, user_id, access_digest, access_expires_at, expires_at, email_proof)
         VALUES ($1, $2, $3, statement_timestamp() + make_interval(secs => $4),
                 statement_timestamp() + make_interval(secs => $5), $6)`,
        [
          sessionId,
          userId,
          access.digest,
          this.durations.accessSeconds,
          this.durations.sessionSeconds,
          emailProof ?? null,
        ],
      );
      await tx.query(
        "INSERT INTO op.session_refresh_tokens (digest, session_id) VALUES ($1, $2)",
        [refresh.digest, sessionId],
      );
      return { sessionId, accessToken: access.raw, refreshToken: refresh.raw };
    });
  }

  async authenticate(
    accessToken: unknown,
  ): Promise<
    { sessionId: string; userId: string; emailProof?: string } | undefined
  > {
    const digest = tokenDigest(accessToken);
    if (!digest) return;
    const result = await this.pool.query<{
      id: string;
      user_id: string;
      email_proof: string | null;
    }>(
      `SELECT id, user_id, email_proof FROM op.sessions
       WHERE access_digest = $1 AND revoked_at IS NULL
         AND access_expires_at > clock_timestamp() AND expires_at > clock_timestamp()`,
      [digest],
    );
    const session = result.rows[0];
    if (session)
      return {
        sessionId: session.id,
        userId: session.user_id,
        ...(session.email_proof ? { emailProof: session.email_proof } : {}),
      };
  }

  async rotate(refreshToken: unknown): Promise<SessionTokens | undefined> {
    const digest = tokenDigest(refreshToken);
    if (!digest) return;
    const access = newToken();
    const refresh = newToken();
    return withPostgresTransaction(this.pool, async (tx) => {
      const reference = await tx.query<{ session_id: string }>(
        "SELECT session_id FROM op.session_refresh_tokens WHERE digest = $1",
        [digest],
      );
      const sessionId = reference.rows[0]?.session_id;
      if (!sessionId) return;
      const locked = await tx.query(
        `SELECT id FROM op.sessions WHERE id = $1 AND revoked_at IS NULL
           AND expires_at > clock_timestamp() FOR UPDATE`,
        [sessionId],
      );
      if (locked.rowCount !== 1) return;

      const consumed = await tx.query(
        `UPDATE op.session_refresh_tokens SET used_at = clock_timestamp()
         WHERE digest = $1 AND session_id = $2 AND used_at IS NULL`,
        [digest, sessionId],
      );
      if (consumed.rowCount !== 1) {
        await tx.query(
          "UPDATE op.sessions SET revoked_at = clock_timestamp() WHERE id = $1",
          [sessionId],
        );
        return;
      }
      const updated = await tx.query(
        `UPDATE op.sessions SET access_digest = $2,
         access_expires_at = least(expires_at, clock_timestamp() + make_interval(secs => $3))
         WHERE id = $1 AND revoked_at IS NULL AND expires_at > clock_timestamp()`,
        [sessionId, access.digest, this.durations.accessSeconds],
      );
      if (updated.rowCount !== 1) return;
      await tx.query(
        "INSERT INTO op.session_refresh_tokens (digest, session_id) VALUES ($1, $2)",
        [refresh.digest, sessionId],
      );
      return { sessionId, accessToken: access.raw, refreshToken: refresh.raw };
    });
  }

  async revokeByRefresh(refreshToken: unknown): Promise<void> {
    const digest = tokenDigest(refreshToken);
    if (!digest) return;
    await this.pool.query(
      `UPDATE op.sessions AS session SET revoked_at = clock_timestamp()
       FROM op.session_refresh_tokens AS token
       WHERE token.digest = $1 AND token.session_id = session.id AND session.revoked_at IS NULL`,
      [digest],
    );
  }

  async revoke(userId: string, sessionId: string): Promise<void> {
    if (!isPlatformId(userId) || !isPlatformId(sessionId)) return;
    await this.pool.query(
      "UPDATE op.sessions SET revoked_at = clock_timestamp() WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL",
      [sessionId, userId],
    );
  }

  async revokeAll(userId: string): Promise<void> {
    if (!isPlatformId(userId)) return;
    await withPostgresTransaction(this.pool, async (tx) => {
      await tx.query(lockUser, [userId]);
      await tx.query(
        "UPDATE op.sessions SET revoked_at = clock_timestamp() WHERE user_id = $1 AND revoked_at IS NULL",
        [userId],
      );
    });
  }
}
