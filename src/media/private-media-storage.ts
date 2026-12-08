import { createHash } from "node:crypto";
import { maxMediaBytes } from "./media-content.js";

export interface PrivateMediaStorage {
  // The logical key is immutable. A retry must keep the first committed bytes.
  put(key: string, bytes: Buffer): Promise<void>;
  read(key: string): Promise<Buffer>;
}

const keyPattern =
  /^op\/[0-9]+[A-Z]+\/[0-9]+[A-Z]+\/(?:original|preview)\.[a-z0-9]+$/;

export class CloudinaryPrivateMedia implements PrivateMediaStorage {
  constructor(
    private readonly cloud: string,
    private readonly apiKey: string,
    private readonly secret: string,
    private readonly transport: typeof fetch = fetch,
  ) {
    if (
      !/^[A-Za-z0-9_-]{1,80}$/.test(cloud) ||
      !/^[0-9]+$/.test(apiKey) ||
      !secret
    )
      throw new TypeError("Invalid media provider configuration");
  }

  private url(key: string, operation: "upload" | "download") {
    if (!keyPattern.test(key)) throw new Error("Invalid private object key");
    return new URL(
      `https://api.cloudinary.com/v1_1/${this.cloud}/raw/${operation}`,
    );
  }

  private signed(values: Record<string, string>) {
    const canonical = Object.keys(values)
      .sort()
      .map((name) => name + "=" + values[name])
      .join("&");
    return {
      ...values,
      api_key: this.apiKey,
      signature: createHash("sha256")
        .update(canonical + this.secret)
        .digest("hex"),
    };
  }

  async put(key: string, bytes: Buffer): Promise<void> {
    const endpoint = this.url(key, "upload");
    const body = new FormData();
    const signed = this.signed({
      public_id: key,
      type: "authenticated",
      overwrite: "false",
      timestamp: String(Math.floor(Date.now() / 1000)),
    });
    for (const [name, value] of Object.entries(signed)) body.set(name, value);
    body.set("file", new Blob([Uint8Array.from(bytes)]), "private.bin");
    const response = await this.transport(endpoint, {
      method: "POST",
      body,
      redirect: "error",
      signal: AbortSignal.timeout(12_000),
    });
    if (!response.ok) throw new Error("Private media write failed");
    const stored = (await response.json()) as {
      public_id?: unknown;
      type?: unknown;
      resource_type?: unknown;
      existing?: unknown;
      bytes?: unknown;
    };
    if (
      stored.public_id !== key ||
      stored.type !== "authenticated" ||
      stored.resource_type !== "raw" ||
      (!stored.existing && stored.bytes !== bytes.length)
    )
      throw new Error("Invalid private media receipt");
    if (stored.existing === true && !(await this.read(key)).equals(bytes))
      throw new Error("Private media receipt differs from the original");
  }

  async read(key: string): Promise<Buffer> {
    const endpoint = this.url(key, "download");
    const now = Math.floor(Date.now() / 1000);
    endpoint.search = new URLSearchParams(
      this.signed({
        public_id: key,
        type: "authenticated",
        timestamp: String(now),
        expires_at: String(now + 30),
      }),
    ).toString();
    const response = await this.transport(endpoint, {
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(12_000),
    });
    if (!response.ok || !response.body)
      throw new Error("Private media read failed");
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      for (;;) {
        const part = await reader.read();
        if (part.done) break;
        size += part.value.byteLength;
        if (size > maxMediaBytes)
          throw new Error("Private media response too large");
        chunks.push(part.value);
      }
    } finally {
      await reader.cancel().catch(() => {});
    }
    return Buffer.concat(chunks, size);
  }
}
