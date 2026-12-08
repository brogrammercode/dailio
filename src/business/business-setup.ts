import { createHash, createHmac } from "node:crypto";
import type { Pool } from "pg";
import { allocatePlatformId } from "../platform/id-allocator.js";
import { isPlatformId } from "../platform/platform-id.js";
import { withPostgresTransaction } from "../platform/postgres-transaction.js";

type SetupActor =
  | { readonly userId: string; readonly kind: "owner" }
  | {
      readonly userId: string;
      readonly kind: "representative";
      readonly canCreateBusiness: boolean;
    };

interface DraftResult {
  readonly businessId: string;
  readonly status: "draft";
  readonly claimToken?: string;
}

export class BusinessSetupRejected extends Error {
  constructor() {
    super("Business setup request cannot be completed");
  }
}

export class BusinessSetupConflict extends Error {
  constructor() {
    super("Business setup key was already used for a different request");
  }
}

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function normalizeEmail(value: unknown): string | undefined {
  if (typeof value !== "string") return;
  const email = value.trim().toLowerCase();
  if (email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    return email;
}

/** Internal setup commands. The caller resolves the actor and verified email on the server. */
export class BusinessSetup {
  private readonly claimKey: Buffer;

  constructor(
    private readonly pool: Pick<Pool, "connect">,
    claimKey: Buffer,
    private readonly claimTtlSeconds: number,
  ) {
    if (
      claimKey.length < 32 ||
      !Number.isSafeInteger(claimTtlSeconds) ||
      claimTtlSeconds <= 0
    ) {
      throw new TypeError("Business setup claim settings are invalid");
    }
    this.claimKey = Buffer.from(claimKey);
  }

  private emailDigest(email: string): string {
    return createHmac("sha256", this.claimKey)
      .update(JSON.stringify(["business-owner-email", email]))
      .digest("hex");
  }

  async createDraft(
    actor: SetupActor,
    request: {
      readonly name: unknown;
      readonly key: unknown;
      readonly intendedOwnerEmail?: unknown;
    },
  ): Promise<DraftResult> {
    const name = typeof request.name === "string" ? request.name.trim() : "";
    const key = request.key;
    const email = normalizeEmail(request.intendedOwnerEmail);
    if (
      !isPlatformId(actor.userId) ||
      (actor.kind !== "owner" && actor.kind !== "representative") ||
      !name ||
      name.length > 200 ||
      typeof key !== "string" ||
      key.length < 16 ||
      key.length > 128 ||
      !/^[A-Za-z0-9_-]+$/.test(key) ||
      (actor.kind === "representative"
        ? actor.canCreateBusiness !== true || !email
        : request.intendedOwnerEmail !== undefined)
    )
      throw new BusinessSetupRejected();

    const keyDigest = sha256(key);
    const inputDigest = createHmac("sha256", this.claimKey)
      .update(
        JSON.stringify([
          "business-setup-request",
          actor.kind,
          name,
          email ?? null,
        ]),
      )
      .digest("hex");
    const claimToken =
      actor.kind === "representative"
        ? createHmac("sha256", this.claimKey)
            .update(JSON.stringify(["business-owner-claim", actor.userId, key]))
            .digest("base64url")
        : undefined;
    const result = (businessId: string): DraftResult => ({
      businessId,
      status: "draft",
      ...(claimToken ? { claimToken } : {}),
    });

    return withPostgresTransaction(this.pool, async (tx) => {
      await tx.query("SELECT set_config('dailio.actor_id', $1, true)", [
        actor.userId,
      ]);
      await tx.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [
        JSON.stringify(["op:business-setup", actor.userId, keyDigest]),
      ]);
      const existing = (
        await tx.query<{ business_id: string; input_digest: string }>(
          "SELECT business_id, input_digest FROM op.business_setup_requests WHERE actor_id = $1 AND key_digest = $2",
          [actor.userId, keyDigest],
        )
      ).rows[0];
      if (existing) {
        if (existing.input_digest !== inputDigest)
          throw new BusinessSetupConflict();
        return result(existing.business_id);
      }

      const businessId = await allocatePlatformId(tx);
      await tx.query("SELECT set_config('dailio.business_id', $1, true)", [
        businessId,
      ]);
      await tx.query(
        "INSERT INTO op.businesses (id, name, status) VALUES ($1, $2, 'draft')",
        [businessId, name],
      );
      if (claimToken && email) {
        await tx.query(
          `INSERT INTO op.business_owner_claims (business_id, claim_digest, email_digest, expires_at)
           VALUES ($1, $2, $3, clock_timestamp() + make_interval(secs => $4))`,
          [
            businessId,
            sha256(claimToken),
            this.emailDigest(email),
            this.claimTtlSeconds,
          ],
        );
      } else {
        await tx.query(
          "INSERT INTO op.business_owners (business_id, user_id) VALUES ($1, $2)",
          [businessId, actor.userId],
        );
      }
      await tx.query(
        "INSERT INTO op.business_setup_requests (actor_id, key_digest, input_digest, business_id) VALUES ($1, $2, $3, $4)",
        [actor.userId, keyDigest, inputDigest, businessId],
      );
      const auditId = await allocatePlatformId(tx);
      await tx.query(
        "INSERT INTO op.business_setup_audit (id, business_id, actor_id, event) VALUES ($1, $2, $3, $4)",
        [
          auditId,
          businessId,
          actor.userId,
          claimToken ? "representative_draft_created" : "owner_draft_created",
        ],
      );
      return result(businessId);
    });
  }

  async acceptOwnership(
    actor: { readonly userId: string; readonly verifiedGoogleEmail: string },
    businessId: unknown,
    claimToken: unknown,
  ): Promise<{ businessId: string; status: "draft" }> {
    const email = normalizeEmail(actor.verifiedGoogleEmail);
    if (
      !isPlatformId(actor.userId) ||
      !isPlatformId(businessId) ||
      !email ||
      typeof claimToken !== "string" ||
      claimToken.length !== 43 ||
      !/^[A-Za-z0-9_-]+$/.test(claimToken)
    ) {
      throw new BusinessSetupRejected();
    }
    const claimDigest = sha256(claimToken);
    const emailDigest = this.emailDigest(email);
    return withPostgresTransaction(this.pool, async (tx) => {
      await tx.query(
        "SELECT set_config('dailio.actor_id', $1, true), set_config('dailio.business_id', $2, true), set_config('dailio.owner_claim', $3, true)",
        [actor.userId, businessId, claimDigest],
      );
      const accepted = await tx.query(
        `UPDATE op.business_owner_claims
         SET consumed_at = clock_timestamp(), accepted_user_id = $4
         WHERE business_id = $1 AND claim_digest = $2 AND email_digest = $3
           AND consumed_at IS NULL AND expires_at > clock_timestamp()`,
        [businessId, claimDigest, emailDigest, actor.userId],
      );
      if (accepted.rowCount !== 1) {
        const replay = await tx.query(
          `SELECT 1 FROM op.business_owner_claims
           WHERE business_id = $1 AND claim_digest = $2 AND email_digest = $3 AND accepted_user_id = $4`,
          [businessId, claimDigest, emailDigest, actor.userId],
        );
        if (replay.rowCount !== 1) throw new BusinessSetupRejected();
        return { businessId, status: "draft" };
      }

      await tx.query(
        "INSERT INTO op.business_owners (business_id, user_id) VALUES ($1, $2)",
        [businessId, actor.userId],
      );
      const auditId = await allocatePlatformId(tx);
      await tx.query(
        "INSERT INTO op.business_setup_audit (id, business_id, actor_id, event) VALUES ($1, $2, $3, 'ownership_accepted')",
        [auditId, businessId, actor.userId],
      );
      return { businessId, status: "draft" };
    });
  }
}
