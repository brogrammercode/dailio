import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { devices } from "playwright-core";
import { browserFixture } from "./browser-fixture.mjs";

test("customer QR reuses the current session and retains the mobile entry when switching", async (t) => {
  const { browser, base } = await browserFixture(t);
  const code = "p-" + randomUUID();
  for (const [label, options] of [
    ["desktop", {}],
    ["phone viewport", devices["Pixel 7"]],
  ]) {
    await t.test(label, async () => {
      const context = await browser.newContext(options);
      try {
        const page = await context.newPage();
        let session = "wrong";
        let loginCalls = 0;
        let refreshes = 0;
        let switches = 0;
        const requests = [];
        await page.route("**/v1/**", async (route) => {
          const path = new URL(route.request().url()).pathname;
          requests.push(path);
          const end = (status, json) =>
            route.fulfill({ status, ...(json ? { json } : {}) });
          if (path === "/v1/customer/qr/" + code)
            return end(200, { businessName: "Training Café" });
          if (path === "/v1/customer/qr/" + code + "/continue") {
            if (!session || session === "expired") return end(401);
            return end(
              200,
              session === "right"
                ? {
                    state: "ready",
                    purpose: "custom-form",
                    label: "Service request",
                  }
                : { state: "account-unavailable" },
            );
          }
          if (path.endsWith("/refresh")) {
            refreshes++;
            if (session === "expired") {
              session = "right";
              return end(204);
            }
            return end(401);
          }
          if (path.endsWith("/logout")) {
            switches++;
            session = null;
            return end(204);
          }
          if (path.endsWith("/intents")) {
            loginCalls++;
            return end(201, {
              state: "synthetic-state",
              nonce: "synthetic-nonce",
            });
          }
          if (path.endsWith("/finish")) {
            assert.deepEqual(route.request().postDataJSON(), {
              state: "synthetic-state",
              idToken: "synthetic-id-token",
            });
            session = "right";
            return end(204);
          }
          return end(404);
        });
        await page.route("https://accounts.google.com/gsi/client", (route) =>
          route.fulfill({
            contentType: "application/javascript",
            body: `
            window.google = {accounts:{id:{
              initialize(input) {
                if (input.nonce !== "synthetic-nonce" || input.auto_select) throw Error("Unexpected GSI input");
                this.callback = input.callback;
              },
              renderButton(host) {
                const button=document.createElement("button");
                button.textContent="Sign in with Google";
                button.onclick=()=>this.callback({credential:"synthetic-id-token"});
                host.append(button);
              },
              disableAutoSelect() {}
            }}};
          `,
          }),
        );
        await page.goto(new URL("/q/" + code, base).toString());
        await page
          .getByText("This account can’t continue", { exact: false })
          .waitFor();
        assert.equal(loginCalls + refreshes + switches, 0);
        assert.equal(await page.getByText("Service request").count(), 0);
        await page.getByRole("button", { name: "Use another account" }).click();
        await page.getByRole("button", { name: "Sign in with Google" }).click();
        await page.getByRole("heading", { name: "Service request" }).waitFor();
        assert.equal(new URL(page.url()).pathname, "/q/" + code);
        assert.equal(switches, 1);
        await page.reload();
        await page.getByRole("heading", { name: "Service request" }).waitFor();
        assert.equal(loginCalls, 1);
        assert.equal(refreshes, 0);
        session = "expired";
        await page.reload();
        await page.getByRole("heading", { name: "Service request" }).waitFor();
        assert.equal(refreshes, 1);
        assert.equal(loginCalls, 1);
        await page.getByRole("button", { name: "हिन्दी" }).click();
        await page.getByText("ग्राहक पोर्टल", { exact: true }).waitFor();
        assert.equal(
          await page.evaluate(() => document.documentElement.lang),
          "hi",
        );
        await page.getByRole("button", { name: "English" }).click();
        assert.equal(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
          true,
        );

        await page.goto(new URL("/q/p-" + randomUUID(), base).toString());
        await page.getByText("This link is unavailable.").waitFor();
        assert.equal(await page.getByText("Service request").count(), 0);
        assert.equal(
          requests.filter((path) => path.endsWith("/continue")).length,
          6,
        );
      } finally {
        await context.close();
      }
    });
  }
});
