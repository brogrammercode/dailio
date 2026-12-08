import { deepStrictEqual, equal, ok } from "node:assert/strict";
import { randomBytes } from "node:crypto";
import type { AddressInfo, Server } from "node:net";
import { test } from "node:test";
import sharp from "sharp";
import { configurationCommands } from "../configuration/command-catalogue.js";
import { configurationFixture } from "../configuration/definition-fixture.js";
import { seedRecordRuntime } from "../configuration/record-fixture.js";
import { contentDigest, maxMediaBytes } from "../media/media-content.js";
import { RecordMedia } from "../media/record-media.js";
import { createApplication } from "./application.js";

test("saved attachments retry in their original Business, inspect privately and attach once", async (t) => {
  let inspect = async () => ({});
  const { pool, command } = await configurationFixture(
    t,
    configurationCommands,
    async (db) => {
      await seedRecordRuntime(db);
      await db.exec(`
      ALTER TABLE op.custom_records ADD UNIQUE (business_id,id);
      CREATE TABLE op.record_media(id text PRIMARY KEY,business_id text,record_id text,added_by text,mime text,
        expected_bytes int,expected_digest text,state text DEFAULT 'pending',updated_at timestamptz DEFAULT now(),
        UNIQUE(business_id,record_id,expected_digest), FOREIGN KEY(business_id,record_id) REFERENCES op.custom_records(business_id,id));
      GRANT SELECT,INSERT ON op.record_media TO fixture_directory;
      GRANT UPDATE(state,updated_at) ON op.record_media TO fixture_directory;
      ALTER TABLE op.record_media ENABLE ROW LEVEL SECURITY;
      ALTER TABLE op.record_media FORCE ROW LEVEL SECURITY;
      CREATE POLICY scoped_media ON op.record_media TO fixture_directory
        USING (business_id=current_setting('dailio.business_id',true))
        WITH CHECK (business_id=current_setting('dailio.business_id',true) AND added_by=current_setting('dailio.actor_id',true));
    `);
      inspect = async () =>
        db.transaction(async (tx) => {
          await tx.exec("SET LOCAL ROLE NONE");
          return (
            await tx.query(`SELECT
        (SELECT count(*)::int FROM op.custom_records) AS records,
        (SELECT count(*)::int FROM op.record_media WHERE state='ready') AS attachments,
        (SELECT count(*)::int FROM op.directory_audit WHERE event='media_attached') AS audit,
        (SELECT count(*)::int FROM op.directory_event_outbox WHERE event='media_attached') AS outbox`)
          ).rows[0] as object;
        });
    },
  );
  const storage = new Map<string, Buffer>();
  let failPreview = true;
  let documentScan: "clean" | "pending" = "pending";
  const passwords = new Map<string, string>();
  const session = (userId: string) => {
    const key = randomBytes(32).toString("base64url");
    passwords.set(key, userId);
    return key;
  };
  const owner = session("1A");
  const otherOwner = session("1B");
  const staff = session("1C");
  const app = await createApplication(
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    {
      media: {
        sessions: {
          async authenticate(token) {
            const userId =
              typeof token === "string" ? passwords.get(token) : undefined;
            return userId ? { userId, sessionId: "7Z" } : undefined;
          },
        },
        media: new RecordMedia(
          pool,
          {
            async put(key, bytes) {
              if (key.endsWith("preview.webp") && failPreview) {
                failPreview = false;
                throw new Error("synthetic provider interrupted");
              }
              if (storage.has(key)) deepStrictEqual(storage.get(key), bytes);
              else storage.set(key, Buffer.from(bytes));
            },
            async read(key) {
              const data = storage.get(key);
              ok(data);
              return data;
            },
          },
          {
            async inspect() {
              return documentScan;
            },
          },
        ),
      },
    },
  );
  t.after(() => app.close());
  await app.listen(0, "127.0.0.1");
  const { port } = (app.getHttpServer() as Server).address() as AddressInfo;
  const url = (business: string, record: string, id = "") =>
    `http://127.0.0.1:${port}/v1/businesses/${business}/records/${record}/attachments${id}`;
  const jpeg = await sharp({
    create: { width: 5, height: 3, channels: 3, background: "#508067" },
  })
    .jpeg()
    .toBuffer();
  const pdf = Buffer.from("%PDF-1.4\nsynthetic fixture\n%%EOF\n");
  const invalid = Buffer.from("not a JPEG");
  const declare = (bytes: Buffer, mime: string) => ({
    bytes: bytes.length,
    mime,
    digest: contentDigest(bytes),
  });
  const body = {
    resourceId: "10A",
    expectedVersion: 1,
    input: {
      values: { "7A": "Unique media fixture" },
      attachments: [
        declare(jpeg, "image/jpeg"),
        declare(pdf, "application/pdf"),
        declare(invalid, "image/jpeg"),
      ],
    },
  };
  const key = "record-attachment-save";
  const save = await command("2A", "custom-record.create", key, body);
  equal(save.status, 200);
  const result = (await save.json()) as {
    id: string;
    attachments: { id: string; state: string }[];
  };
  deepStrictEqual(
    await (await command("2A", "custom-record.create", key, body)).json(),
    result,
  );
  equal(result.attachments.length, 3);
  equal(storage.size, 0);
  const [photo, document, bogus] = result.attachments.map(({ id }) => id);
  const get = (path: string, token: string) =>
    fetch(path, { headers: { Authorization: "Bearer " + token } });
  const put = (id: string, content: Buffer, actor = owner, business = "2A") =>
    fetch(url(business, result.id, "/" + id), {
      method: "PUT",
      headers: {
        Authorization: "Bearer " + actor,
        "Content-Type": "application/octet-stream",
      },
      body: Uint8Array.from(content),
    });

  const status = await get(url("2A", result.id), owner);
  equal(status.status, 200);
  equal(((await status.json()) as { items: unknown[] }).items.length, 3);
  equal((await get(url("2A", result.id), staff)).status, 403);
  equal((await put(photo!, jpeg, otherOwner, "2B")).status, 403);
  equal((await put(photo!, jpeg, staff)).status, 403);
  equal((await put(photo!, Buffer.alloc(jpeg.length))).status, 422);
  equal((await put(photo!, Buffer.alloc(maxMediaBytes + 1))).status, 413);
  equal(
    (await get(url("2A", result.id, "/" + photo + "/content"), owner)).status,
    403,
  );
  equal(
    ((await (await put(photo!, jpeg)).json()) as { state: string }).state,
    "failed",
  );
  equal(
    (await get(url("2A", result.id, "/" + photo + "/content"), owner)).status,
    403,
  );
  const retries = await Promise.all([put(photo!, jpeg), put(photo!, jpeg)]);
  for (const response of retries)
    equal(((await response.json()) as { state: string }).state, "ready");
  const image = await get(
    url("2A", result.id, "/" + photo + "/content"),
    owner,
  );
  equal(image.headers.get("content-type"), "image/webp");
  equal(image.headers.get("cache-control"), "private, no-store");
  equal(
    (await sharp(Buffer.from(await image.arrayBuffer())).metadata()).format,
    "webp",
  );
  equal(
    (await get(url("2B", result.id, "/" + photo + "/content"), otherOwner))
      .status,
    403,
  );
  equal(
    (await get(url("2A", result.id, "/" + photo + "/content"), staff)).status,
    403,
  );

  equal(
    ((await (await put(document!, pdf)).json()) as { state: string }).state,
    "quarantined",
  );
  equal(
    (await get(url("2A", result.id, "/" + document + "/content"), owner))
      .status,
    403,
  );
  documentScan = "clean";
  equal(
    ((await (await put(document!, pdf)).json()) as { state: string }).state,
    "ready",
  );
  deepStrictEqual(
    Buffer.from(
      await (
        await get(url("2A", result.id, "/" + document + "/content"), owner)
      ).arrayBuffer(),
    ),
    pdf,
  );
  equal(
    ((await (await put(bogus!, invalid)).json()) as { state: string }).state,
    "rejected",
  );
  equal(
    (await get(url("2A", result.id, "/" + bogus + "/content"), owner)).status,
    403,
  );
  deepStrictEqual(await inspect(), {
    records: 1,
    attachments: 2,
    audit: 2,
    outbox: 2,
  });
  equal(storage.size, 3);
});
