import { deepStrictEqual, equal, ok, rejects } from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { CloudinaryPrivateMedia } from "./private-media-storage.js";

test("Cloudinary adapter fixes private object scope and checks immutable replay receipts", async () => {
  const key = "op/2A/3A/original.pdf";
  const bytes = Buffer.from("synthetic private document");
  const secret = "synthetic-example-key";
  const paths: string[] = [];
  let duplicate = false;
  let corrupt = false;
  const transport: typeof fetch = async (input, init) => {
    const endpoint = input as URL;
    equal(endpoint.origin, "https://api.cloudinary.com");
    equal(init?.redirect, "error");
    paths.push(endpoint.pathname);
    const form =
      init?.body instanceof FormData ? init.body : endpoint.searchParams;
    equal(form.get("public_id"), key);
    equal(form.get("type"), "authenticated");
    equal(form.get("api_key"), "1234");
    const values = [...form.entries()]
      .filter(([name]) => !["file", "api_key", "signature"].includes(name))
      .sort(([a], [b]) => a.localeCompare(b));
    const signed =
      values.map(([name, value]) => name + "=" + value).join("&") + secret;
    equal(
      form.get("signature"),
      createHash("sha256").update(signed).digest("hex"),
    );
    if (form instanceof FormData) {
      equal(form.get("overwrite"), "false");
      const file = form.get("file");
      ok(file instanceof Blob);
      deepStrictEqual(Buffer.from(await file.arrayBuffer()), bytes);
      return Response.json({
        public_id: key,
        type: "authenticated",
        resource_type: "raw",
        bytes: bytes.length,
        existing: duplicate,
      });
    }
    ok(Number(form.get("expires_at")) > Number(form.get("timestamp")));
    return new Response(corrupt ? "different" : Uint8Array.from(bytes));
  };
  const provider = new CloudinaryPrivateMedia(
    "synthetic",
    "1234",
    secret,
    transport,
  );
  await provider.put(key, bytes);
  duplicate = true;
  await provider.put(key, bytes);
  deepStrictEqual(await provider.read(key), bytes);
  corrupt = true;
  await rejects(provider.put(key, bytes), /differs/);
  await rejects(
    provider.read("https://foreign.example.test/asset"),
    /Invalid private object key/,
  );
  deepStrictEqual(paths, [
    "/v1_1/synthetic/raw/upload",
    "/v1_1/synthetic/raw/upload",
    "/v1_1/synthetic/raw/download",
    "/v1_1/synthetic/raw/download",
    "/v1_1/synthetic/raw/upload",
    "/v1_1/synthetic/raw/download",
  ]);
});
