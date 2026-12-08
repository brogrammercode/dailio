import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { publishModule } from "../dist/configuration/publication.js";
import { withVerifiedBusinessContext } from "../dist/platform/business-transaction.js";
import { ProtectedCommands } from "../dist/platform/protected-commands.js";
import {
  beginModuleWork,
  finishModuleWork,
  lockPublicationScopes,
} from "../dist/platform/publication-locks.js";

export async function publicationRace(admin, one, two, three, waitForLock) {
  await admin.query(
    await readFile(
      new URL("./native-publication-fixture.sql", import.meta.url),
      "utf8",
    ),
  );
  const context = { businessId: "2A", actorId: "1P", caller: "operator" };
  const commands = new ProtectedCommands(two, [publishModule]);
  const publish = (key) =>
    commands.dispatch(
      { userId: "1P", caller: "operator", active: true },
      "2A",
      publishModule.id,
      key,
      { resourceId: "6A", expectedVersion: 2, input: {} },
    );
  let entered, release;
  const started = new Promise((resolve) => {
    entered = resolve;
  });
  const hold = new Promise((resolve) => {
    release = resolve;
  });
  const first = withVerifiedBusinessContext(one, context, async (tx) => {
    assert.equal(await beginModuleWork(tx, "6A", 1, "12A", "attendance"), true);
    entered();
    await hold;
  });
  void first.catch(() => release());
  await Promise.race([started, first]);
  const blocked = publish("native-publication-blocked-key");
  void blocked.catch(() => {});
  try {
    await waitForLock(admin, ["fixture-worker-two"]);
    // The affected start is holding its transaction open while another module starts.
    assert.equal(
      await withVerifiedBusinessContext(three, context, (tx) =>
        beginModuleWork(tx, "6B", 1, "12B", "subscription"),
      ),
      true,
    );
  } finally {
    release();
    await first;
  }
  await assert.rejects(blocked, { code: "PUBLICATION_BLOCKED" });
  await withVerifiedBusinessContext(one, context, (tx) =>
    finishModuleWork(tx, "6A", "12A"),
  );

  let queuedStart;
  const publishing = await withVerifiedBusinessContext(
    three,
    context,
    async (tx) => {
      await lockPublicationScopes(tx, "2A", "module", ["6A"]);
      const waitingPublish = publish("native-publication-winning-key");
      void waitingPublish.catch(() => {});
      await waitForLock(admin, ["fixture-worker-two"]);
      queuedStart = withVerifiedBusinessContext(one, context, (other) =>
        beginModuleWork(other, "6A", 1, "12C", "approval"),
      );
      void queuedStart.catch(() => {});
      await waitForLock(admin, ["fixture-worker-two", "fixture-worker-one"]);
      return { waitingPublish };
    },
  );
  assert.deepEqual(await publishing.waitingPublish, {
    id: "6A",
    publishedVersion: 2,
  });
  assert.equal(await queuedStart, false);
  assert.equal(
    await withVerifiedBusinessContext(one, context, (tx) =>
      beginModuleWork(tx, "6A", 2, "12C", "approval"),
    ),
    true,
  );
  console.log(
    "PASS P3-09: affected work blocks publication, unrelated work proceeds, and stale starts lose the publication race",
  );
}
