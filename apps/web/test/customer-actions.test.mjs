import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { browserFixture } from "./browser-fixture.mjs";

test("customer sees a refreshed form after a stale submission and retries a lost response with one key", async (t) => {
  const { browser, base } = await browserFixture(t);
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  let revision = 1;
  let committedKey;
  let effects = 0;
  const prefix = "/v1/customer/qr/m-" + randomUUID();
  await page.route("**" + prefix + "**", async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    const end = (status, json) => route.fulfill({ status, json });
    if (path === prefix) return end(200, { businessName: "Training Café" });
    if (path.endsWith("/continue"))
      return end(200, {
        state: "ready",
        purpose: "custom-form",
        label: "Service request",
        actions: [
          {
            id: "customer.form.submit@1",
            expectedVersion: revision,
            configurationVersion: revision,
            fields: [
              {
                id: "7A",
                label: revision === 1 ? "Code" : "Reference",
                kind: "short-text",
                required: true,
              },
            ],
          },
        ],
      });
    if (!path.endsWith("/actions")) return end(404, {});
    const input = req.postDataJSON();
    if (input.expectedVersion !== revision)
      return end(412, { code: "VERSION_CONFLICT" });
    assert.equal(input.configurationVersion, revision);
    const key = req.headers()["idempotency-key"];
    assert.ok(key);
    if (!committedKey) {
      committedKey = key;
      effects++;
      return end(503, { code: "DEPENDENCY_UNAVAILABLE" });
    }
    assert.equal(key, committedKey);
    assert.deepEqual(input.values, { "7A": "Fresh synthetic form" });
    return end(200, { id: "90A", status: "confirmed" });
  });
  await page.goto(
    new URL(prefix.replace("/v1/customer/qr/", "/q/"), base).toString(),
  );
  await page.getByLabel("Code", { exact: true }).fill("Stale synthetic form");
  revision = 2;
  await page.getByRole("button", { name: "Send request" }).click();
  await page
    .getByRole("button", { name: "The form changed. Load the current form." })
    .click();
  await page
    .getByLabel("Reference", { exact: true })
    .fill("Fresh synthetic form");
  assert.equal(await page.getByLabel("Code", { exact: true }).count(), 0);
  await page.getByRole("button", { name: "Send request" }).click();
  await page.getByRole("button", { name: "Retry the same request" }).click();
  await page.getByText("Request confirmed.").waitFor();
  assert.equal(effects, 1);
});
