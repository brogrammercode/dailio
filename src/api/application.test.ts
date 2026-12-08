import { deepStrictEqual, equal, match, ok } from "node:assert/strict";
import type { AddressInfo, Server } from "node:net";
import { test } from "node:test";
import { createApplication } from "./application.js";

test("native Nest HTTP exposes versioned liveness, OpenAPI, and safe errors", async (context) => {
  const app = await createApplication();
  context.after(() => app.close());
  await app.listen(0, "127.0.0.1");
  const { port } = (app.getHttpServer() as Server).address() as AddressInfo;
  const base = `http://127.0.0.1:${port}`;

  const health = await fetch(`${base}/v1/health`);
  equal(health.status, 200);
  equal(health.headers.get("cache-control"), "no-store");
  deepStrictEqual(await health.json(), { status: "ok" });

  const contract = await fetch(`${base}/openapi.json`);
  equal(contract.status, 200);
  const spec = (await contract.json()) as {
    paths: Record<string, { get: { operationId: string } }>;
  };
  equal(spec.paths["/v1/health"]?.get.operationId, "getLiveness");

  const missing = await fetch(`${base}/health?detail=synthetic-private`);
  equal(missing.status, 404);
  const correlationId = missing.headers.get("x-correlation-id");
  ok(correlationId);
  match(correlationId, /^[0-9a-f-]{36}$/);
  deepStrictEqual(await missing.json(), { code: "NOT_FOUND", correlationId });
});
