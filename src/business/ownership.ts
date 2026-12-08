import { createHmac } from "node:crypto";
import type {
  BusinessAuthority,
  BusinessCommandAccess,
} from "../platform/business-access.js";
import type { BusinessTransaction } from "../platform/business-transaction.js";
import { allocatePlatformId } from "../platform/id-allocator.js";
import { isPlatformId } from "../platform/platform-id.js";
import type { PostgresPool } from "../platform/postgres-transaction.js";
import {
  auditDirectory,
  directoryDigest,
  DirectoryRejected,
  runDirectoryCommand,
} from "./directory-command.js";
import {
  normalizeDirectoryEmail,
  requireDirectoryPerson,
} from "./directory.js";

export const ownershipPermissions = {
  manage: "directory.owner.manage",
  accept: "directory.owner.accept-self",
} as const;

const ownerOnly: BusinessCommandAccess = {
  permission: ownershipPermissions.manage,
  allowedCallers: ["operator"],
};

async function requireActiveOwner(
  tx: BusinessTransaction,
  userId: string,
): Promise<void> {
  const owner = await tx.query(
    "SELECT user_id FROM op.business_owners WHERE business_id = $1 AND user_id = $2 AND revoked_at IS NULL",
    [tx.businessId, userId],
  );
  if (owner.rowCount !== 1) throw new DirectoryRejected();
}

async function revokeWithRemainingOwner(
  tx: BusinessTransaction,
  outgoingId: string,
): Promise<void> {
  const removed = await tx.query(
    `UPDATE op.business_owners AS outgoing SET revoked_at = clock_timestamp()
     WHERE outgoing.business_id = $1 AND outgoing.user_id = $2 AND outgoing.revoked_at IS NULL
       AND EXISTS (SELECT 1 FROM op.business_owners AS remaining
         WHERE remaining.business_id = outgoing.business_id
           AND remaining.user_id <> outgoing.user_id AND remaining.revoked_at IS NULL)`,
    [tx.businessId, outgoingId],
  );
  if (removed.rowCount !== 1) throw new DirectoryRejected();
}

async function publishOwnershipEvent(
  tx: BusinessTransaction,
  event: "ownership_transferred" | "ownership_relinquished",
  subjectId: string,
  outgoingId: string,
): Promise<void> {
  const active = await tx.query<{ user_id: string }>(
    "SELECT user_id FROM op.business_owners WHERE business_id = $1 AND revoked_at IS NULL ORDER BY user_id",
    [tx.businessId],
  );
  const recipients = [
    ...new Set([outgoingId, ...active.rows.map((row) => row.user_id)]),
  ].sort();
  await tx.query(
    `INSERT INTO op.ownership_security_outbox (id,business_id,event,subject_id,recipient_user_ids)
     VALUES ($1,$2,$3,$4,$5::text[])`,
    [await allocatePlatformId(tx), tx.businessId, event, subjectId, recipients],
  );
  await auditDirectory(tx, event, subjectId);
}

// Supply a dedicated ownership-role pool and server-resolved authority, not a request DTO.
export class BusinessOwnership {
  private readonly intentKey: Buffer;
  constructor(
    private readonly pool: PostgresPool,
    intentKey: Buffer,
    private readonly ttlSeconds: number,
  ) {
    if (
      intentKey.length < 32 ||
      !Number.isSafeInteger(ttlSeconds) ||
      ttlSeconds <= 0
    ) {
      throw new TypeError("Ownership transfer settings are invalid");
    }
    this.intentKey = Buffer.from(intentKey);
  }

  async beginTransfer(
    authority: BusinessAuthority,
    businessId: unknown,
    key: unknown,
    incomingPerson: unknown,
    intendedEmail: unknown,
  ) {
    const email = normalizeDirectoryEmail(intendedEmail);
    if (!isPlatformId(incomingPerson) || typeof key !== "string")
      throw new DirectoryRejected();
    const token = this.mac(
      ["op:owner-transfer", authority.businessId, authority.actorId, key],
      "base64url",
    );
    const emailDigest = this.mac(["op:owner-transfer-email", email], "hex");
    const issued = await runDirectoryCommand(
      this.pool,
      authority,
      businessId,
      ownerOnly,
      "ownership.begin-transfer",
      key,
      [incomingPerson, emailDigest],
      async (tx) => {
        const person = await requireDirectoryPerson(tx, incomingPerson);
        if (!person.user_id || person.user_id === tx.actorId)
          throw new DirectoryRejected();
        const id = await allocatePlatformId(tx);
        await tx.query(
          `INSERT INTO op.ownership_transfers
           (id,business_id,outgoing_user_id,incoming_user_id,incoming_person_id,token_digest,email_digest,expires_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,clock_timestamp() + make_interval(secs => $8))`,
          [
            id,
            tx.businessId,
            tx.actorId,
            person.user_id,
            incomingPerson,
            directoryDigest(token),
            emailDigest,
            this.ttlSeconds,
          ],
        );
        await auditDirectory(tx, "ownership_transfer_invited", id);
        return { id };
      },
      (tx) => requireActiveOwner(tx, tx.actorId),
    );
    return { id: issued.id, token };
  }

  async acceptTransfer(
    authority: BusinessAuthority,
    businessId: unknown,
    key: unknown,
    token: unknown,
    verifiedEmail: unknown,
  ) {
    const email = normalizeDirectoryEmail(verifiedEmail);
    if (
      typeof token !== "string" ||
      token.length !== 43 ||
      !/^[a-zA-Z0-9_-]+$/.test(token)
    )
      throw new DirectoryRejected();
    const tokenDigest = directoryDigest(token);
    const emailDigest = this.mac(["op:owner-transfer-email", email], "hex");
    return runDirectoryCommand(
      this.pool,
      authority,
      businessId,
      {
        permission: ownershipPermissions.accept,
        allowedCallers: ["operator", "customer-qr"],
      },
      "ownership.accept-transfer",
      key,
      [tokenDigest, emailDigest],
      async (tx) => {
        const transfer = (
          await tx.query<{
            id: string;
            outgoing_user_id: string;
            incoming_person_id: string;
          }>(
            `SELECT id,outgoing_user_id,incoming_person_id FROM op.ownership_transfers
           WHERE business_id = $1 AND token_digest = $2 AND email_digest = $3 AND incoming_user_id = $4
             AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > clock_timestamp()`,
            [tx.businessId, tokenDigest, emailDigest, tx.actorId],
          )
        ).rows[0];
        if (!transfer) throw new DirectoryRejected();
        const person = await requireDirectoryPerson(
          tx,
          transfer.incoming_person_id,
        );
        if (person.user_id !== tx.actorId) throw new DirectoryRejected();
        await requireActiveOwner(tx, transfer.outgoing_user_id);
        await tx.query(
          `INSERT INTO op.business_owners AS ownership (business_id,user_id) VALUES ($1,$2)
           ON CONFLICT (business_id,user_id) DO UPDATE SET revoked_at = NULL
           WHERE ownership.revoked_at IS NOT NULL`,
          [tx.businessId, tx.actorId],
        );
        await revokeWithRemainingOwner(tx, transfer.outgoing_user_id);
        await tx.query(
          "UPDATE op.ownership_transfers SET accepted_at = clock_timestamp() WHERE business_id = $1 AND id = $2",
          [tx.businessId, transfer.id],
        );
        await publishOwnershipEvent(
          tx,
          "ownership_transferred",
          transfer.id,
          transfer.outgoing_user_id,
        );
        return { id: transfer.id };
      },
    );
  }

  async revokeTransfer(
    authority: BusinessAuthority,
    businessId: unknown,
    key: unknown,
    transferId: unknown,
  ) {
    if (!isPlatformId(transferId)) throw new DirectoryRejected();
    return runDirectoryCommand(
      this.pool,
      authority,
      businessId,
      ownerOnly,
      "ownership.revoke-transfer",
      key,
      [transferId],
      async (tx) => {
        const revoked = await tx.query(
          `UPDATE op.ownership_transfers SET revoked_at = clock_timestamp()
         WHERE business_id = $1 AND id = $2 AND outgoing_user_id = $3 AND accepted_at IS NULL AND revoked_at IS NULL`,
          [tx.businessId, transferId, tx.actorId],
        );
        if (revoked.rowCount !== 1) throw new DirectoryRejected();
        await auditDirectory(tx, "ownership_transfer_revoked", transferId);
        return { id: transferId };
      },
      (tx) => requireActiveOwner(tx, tx.actorId),
    );
  }

  async relinquish(
    authority: BusinessAuthority,
    businessId: unknown,
    key: unknown,
  ) {
    return runDirectoryCommand(
      this.pool,
      authority,
      businessId,
      ownerOnly,
      "ownership.relinquish",
      key,
      [],
      async (tx) => {
        await revokeWithRemainingOwner(tx, tx.actorId);
        await publishOwnershipEvent(
          tx,
          "ownership_relinquished",
          tx.businessId,
          tx.actorId,
        );
        return { id: tx.businessId };
      },
    );
  }

  private mac(parts: string[], encoding: "hex" | "base64url") {
    return createHmac("sha256", this.intentKey)
      .update(JSON.stringify(parts))
      .digest(encoding);
  }
}
