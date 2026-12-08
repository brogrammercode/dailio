import { auditDirectory } from "../business/directory-audit.js";
import {
  evaluateScopedBusinessOperation,
  type ReadOnlyQueries,
} from "../business/business-authority-resolver.js";
import {
  withVerifiedBusinessContext,
  type BusinessTransaction,
} from "../platform/business-transaction.js";
import { allocatePlatformId } from "../platform/id-allocator.js";
import { isPlatformId } from "../platform/platform-id.js";
import type { PostgresPool } from "../platform/postgres-transaction.js";
import { CommandFailure } from "../platform/protected-commands.js";
import {
  contentDigest,
  hasImageKind,
  matchesDocument,
  renderWebp,
  type DocumentInspection,
  type MediaDeclaration,
  type MediaKind,
} from "./media-content.js";
import type { PrivateMediaStorage } from "./private-media-storage.js";

const suffix: Record<MediaKind, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
  "text/csv": "csv",
  "application/vnd.ms-excel": "xls",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
    "docx",
};

type MediaState = "pending" | "quarantined" | "failed" | "rejected" | "ready";
interface MediaRow extends MediaDeclaration {
  id: string;
  state: MediaState;
  added_by: string;
}
const publicFields =
  "id,mime,expected_bytes AS bytes,expected_digest AS digest,state,added_by";

function deny(): never {
  throw new CommandFailure(403, "FORBIDDEN");
}

async function recordFacts(
  tx: ReadOnlyQueries,
  businessId: string,
  recordId: string,
) {
  const row = (
    await tx.query<{ created_by: string }>(
      `SELECT record.created_by FROM op.custom_records AS record
     JOIN op.businesses AS business ON business.id=record.business_id
     WHERE record.business_id=$1 AND record.id=$2 AND business.status='active'`,
      [businessId, recordId],
    )
  ).rows[0];
  if (row)
    return { businessId, resourceId: recordId, ownerUserId: row.created_by };
}

async function requireMediaAccess(
  tx: BusinessTransaction,
  recordId: string,
  permission: "media.attach" | "media.read",
) {
  const result = await evaluateScopedBusinessOperation(
    tx,
    { userId: tx.actorId, caller: tx.caller, active: true },
    tx.businessId,
    {
      permission,
      resourceKind: "custom-record",
      requiresRecord: true,
      allowedCallers: ["operator"],
    },
    { resourceId: recordId },
    recordFacts,
  );
  if (!result.allowed) return deny();
}

export async function reserveSavedAttachments(
  tx: BusinessTransaction,
  recordId: string,
  files: MediaDeclaration[],
) {
  await requireMediaAccess(tx, recordId, "media.attach");
  const attachments = [];
  for (const file of files) {
    const id = await allocatePlatformId(tx);
    await tx.query(
      `INSERT INTO op.record_media(id,business_id,record_id,added_by,mime,expected_bytes,expected_digest)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [
        id,
        tx.businessId,
        recordId,
        tx.actorId,
        file.mime,
        file.bytes,
        file.digest,
      ],
    );
    attachments.push({ id, state: "pending" });
  }
  return attachments;
}

function publicState(row: MediaRow) {
  return { id: row.id, state: row.state, mime: row.mime, bytes: row.bytes };
}

function keys(tx: BusinessTransaction, row: MediaRow) {
  const root = `op/${tx.businessId}/${row.id}`;
  return {
    original: `${root}/original.${suffix[row.mime]}`,
    preview: `${root}/preview.webp`,
  };
}

export class RecordMedia {
  constructor(
    private readonly pool: PostgresPool,
    private readonly storage: PrivateMediaStorage,
    private readonly inspection?: DocumentInspection,
  ) {}

  private scope<T>(
    actorId: string,
    businessId: string,
    recordId: string,
    run: (tx: BusinessTransaction) => Promise<T>,
  ) {
    if (![actorId, businessId, recordId].every(isPlatformId)) return deny();
    return withVerifiedBusinessContext(
      this.pool,
      { actorId, businessId, caller: "operator" },
      run,
    );
  }

  list(actorId: string, businessId: string, recordId: string) {
    return this.scope(actorId, businessId, recordId, async (tx) => {
      await requireMediaAccess(tx, recordId, "media.read");
      const rows = (
        await tx.query<MediaRow>(
          `SELECT ${publicFields} FROM op.record_media WHERE business_id=$1 AND record_id=$2 ORDER BY id LIMIT 25`,
          [tx.businessId, recordId],
        )
      ).rows;
      return { items: rows.map(publicState) };
    });
  }

  upload(
    actorId: string,
    businessId: string,
    recordId: string,
    id: string,
    length: number,
    read: () => Promise<Buffer>,
  ) {
    return this.scope(actorId, businessId, recordId, async (tx) => {
      await requireMediaAccess(tx, recordId, "media.attach");
      if (!isPlatformId(id)) return deny();
      const row = (
        await tx.query<MediaRow>(
          `SELECT ${publicFields} FROM op.record_media WHERE business_id=$1 AND record_id=$2 AND id=$3 FOR UPDATE`,
          [tx.businessId, recordId, id],
        )
      ).rows[0];
      if (!row || row.added_by !== tx.actorId) return deny();
      if (length !== row.bytes)
        throw new CommandFailure(422, "MEDIA_CONTENT_CHANGED");
      const content = await read();
      if (content.length !== row.bytes || contentDigest(content) !== row.digest)
        throw new CommandFailure(422, "MEDIA_CONTENT_CHANGED");
      if (row.state === "ready" || row.state === "rejected")
        return publicState(row);

      const state = await this.accept(tx, row, content);
      await requireMediaAccess(tx, recordId, "media.attach");
      if (state !== row.state) {
        await tx.query(
          `UPDATE op.record_media SET state=$4,updated_at=clock_timestamp()
           WHERE business_id=$1 AND record_id=$2 AND id=$3`,
          [tx.businessId, recordId, id, state],
        );
        if (state === "ready" || state === "rejected")
          await auditDirectory(
            tx,
            state === "ready" ? "media_attached" : "media_rejected",
            id,
          );
      }
      return publicState({ ...row, state });
    });
  }

  private async accept(
    tx: BusinessTransaction,
    row: MediaRow,
    content: Buffer,
  ): Promise<MediaState> {
    const object = keys(tx, row);
    if (hasImageKind(row.mime)) {
      let preview: Buffer;
      try {
        preview = await renderWebp(content, row.mime);
      } catch {
        return "rejected";
      }
      try {
        await this.storage.put(object.original, content);
        await this.storage.put(object.preview, preview);
        return "ready";
      } catch {
        return "failed";
      }
    }
    if (!matchesDocument(content, row.mime)) return "rejected";
    try {
      await this.storage.put(object.original, content);
    } catch {
      return "failed";
    }
    try {
      const verdict = await this.inspection?.inspect(content, row.mime);
      if (verdict === "rejected") return "rejected";
      if (verdict === "clean") return "ready";
    } catch {
      // Keep the object private until a supported inspection completes.
    }
    return "quarantined";
  }

  async download(
    actorId: string,
    businessId: string,
    recordId: string,
    id: string,
  ) {
    const result = await this.scope(
      actorId,
      businessId,
      recordId,
      async (tx) => {
        await requireMediaAccess(tx, recordId, "media.read");
        if (!isPlatformId(id)) return deny();
        const row = (
          await tx.query<MediaRow>(
            `SELECT ${publicFields} FROM op.record_media
         WHERE business_id=$1 AND record_id=$2 AND id=$3 AND state='ready'`,
            [tx.businessId, recordId, id],
          )
        ).rows[0];
        if (!row) return deny();
        const image = hasImageKind(row.mime);
        const object = keys(tx, row);
        return {
          key: image ? object.preview : object.original,
          mime: image ? "image/webp" : row.mime,
        };
      },
    );
    return { content: await this.storage.read(result.key), mime: result.mime };
  }
}
