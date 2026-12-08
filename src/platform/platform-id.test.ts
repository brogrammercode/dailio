import { equal, throws } from "node:assert/strict";
import { test } from "node:test";
import { formatPlatformId, isPlatformId } from "./platform-id.js";

test("formats epoch IDs exactly through alphabetic rollover", () => {
  const epoch = 9_007_199_254_740_993n;
  for (const [sequence, suffix] of [
    [1n, "A"],
    [26n, "Z"],
    [27n, "AA"],
    [52n, "AZ"],
    [53n, "BA"],
    [703n, "AAA"],
  ] as const) {
    const id = formatPlatformId(epoch, sequence);
    equal(id, `${epoch}${suffix}`);
    equal(isPlatformId(id), true);
  }
  throws(() => formatPlatformId(-1n, 1n), RangeError);
  throws(() => formatPlatformId(epoch, 0n), RangeError);
});

test("rejects noncanonical or out-of-range epoch IDs at the wire boundary", () => {
  for (const id of [
    undefined,
    123,
    "001A",
    "1a",
    "1-A",
    "1",
    "1A\n",
    "9223372036854775808A",
  ]) {
    equal(isPlatformId(id), false);
  }
  equal(isPlatformId("0A"), true);
});
