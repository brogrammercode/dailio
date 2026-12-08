import assert from "node:assert/strict";
import { test } from "node:test";
import { browserFixture } from "./browser-fixture.mjs";

test("desktop representative edits, previews and confirms publication, then loses expired grant access", async (t) => {
  const { browser, base } = await browserFixture(t);
  const page = await browser.newPage({
    viewport: { width: 1060, height: 850 },
  });
  let version = 1;
  let publishedVersion = null;
  let expired = false;
  let fieldName = "Original";
  let previewed = false;
  let firstKey;
  let losesResponse = true;
  const scopes = [
    "configuration.read",
    "configuration.edit-draft",
    "configuration.preview",
    "configuration.publish",
  ];
  await page.route("**/v1/**", async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    const end = (status, json) => route.fulfill({ status, json });
    if (expired) return end(403, { code: "FORBIDDEN" });
    if (path.endsWith("/configuration"))
      return end(200, {
        businessName: "Training Café",
        scopes,
        modules: [{ id: "6A", label: "Checklist" }],
      });
    if (path.endsWith("/modules/6A"))
      return end(200, {
        id: "6A",
        label: "Checklist",
        version,
        publishedVersion,
        scopes,
        types: [{ id: "10A", label: "Item" }],
        fields: [
          {
            id: "7A",
            typeId: "10A",
            label: fieldName,
            kind: "short-text",
            required: true,
          },
        ],
      });
    const input = req.postDataJSON();
    const key = req.headers()["idempotency-key"];
    assert.ok(key);
    if (path.endsWith("configuration.field.rename@1")) {
      if (losesResponse) {
        firstKey = key;
        fieldName = input.input.label;
        version++;
        losesResponse = false;
        return end(503, { code: "DEPENDENCY_UNAVAILABLE" });
      }
      assert.equal(key, firstKey);
      return end(200, { id: "6A", version });
    }
    if (path.endsWith("configuration.preview.run@1")) {
      assert.equal(input.expectedVersion, 2);
      assert.deepEqual(input.input.values, { "7A": "Sample" });
      assert.equal(input.input.synthetic, true);
      previewed = true;
      return end(200, { passed: true });
    }
    if (path.endsWith("configuration.module.publish@1")) {
      assert.ok(previewed);
      assert.equal(input.expectedVersion, 2);
      publishedVersion = version;
      return end(200, { id: "6A", publishedVersion });
    }
    return end(404, { code: "NOT_FOUND" });
  });
  await page.goto(new URL("/configure/2A", base).toString());
  await page.getByRole("button", { name: "Checklist" }).click();
  await page.locator(".inline-form").getByLabel("Field name").fill("Edited");
  await page.getByRole("button", { name: "Save field name" }).click();
  await page
    .getByText("Could not confirm the change.", { exact: false })
    .waitFor();
  await page.getByRole("button", { name: "Try again" }).click();
  await page.getByText("Revision 2").waitFor();
  await page.getByLabel("Edited", { exact: true }).fill("Sample");
  await page.getByRole("button", { name: "Run synthetic preview" }).click();
  await page.getByText("Synthetic preview passed.").waitFor();
  await page.getByRole("button", { name: "Publish revision" }).click();
  assert.equal(publishedVersion, null);
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await page.getByText("Published 2", { exact: false }).waitFor();
  assert.equal(publishedVersion, 2);
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    true,
  );

  expired = true;
  await page.reload();
  await page
    .getByText("Configuration access is unavailable.", { exact: false })
    .waitFor();
  assert.equal(await page.getByText("Training Café").count(), 0);
  assert.equal(
    await page.getByRole("button", { name: "Publish revision" }).count(),
    0,
  );
});
