import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { createServer } from "vite";

export async function browserFixture(t) {
  const server = await createServer({
    configFile: false,
    define: {
      "import.meta.env.VITE_OP_GOOGLE_CLIENT_ID": JSON.stringify(
        "synthetic-client.example.test",
      ),
    },
    server: { host: "127.0.0.1", port: 0 },
  });
  await server.listen();
  t.after(() => server.close());
  const path =
    process.env.OP_CHROME_PATH ??
    (process.platform === "win32"
      ? join(
          process.env.ProgramFiles,
          "Google",
          "Chrome",
          "Application",
          "chrome.exe",
        )
      : "/usr/bin/chromium");
  assert.ok(
    existsSync(path),
    "Set OP_CHROME_PATH to a local Chromium executable.",
  );
  const browser = await chromium.launch({
    executablePath: path,
    headless: true,
  });
  t.after(() => browser.close());
  return { browser, base: server.resolvedUrls.local[0] };
}
