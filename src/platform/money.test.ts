import { deepStrictEqual, throws } from "node:assert/strict";
import { test } from "node:test";
import { InrMoney } from "./money.js";

test("adds and transports INR with exact integer minor units", () => {
  const amount = InrMoney.fromWire("INR", "9007199254740993").add(
    InrMoney.fromWire("INR", "-3"),
  );
  deepStrictEqual(amount.toWire(), {
    currency: "INR",
    minorUnits: "9007199254740990",
  });
  deepStrictEqual(InrMoney.fromWire("INR", "-9223372036854775808").toWire(), {
    currency: "INR",
    minorUnits: "-9223372036854775808",
  });
});

test("rejects unsafe inputs and overflow", () => {
  for (const value of [
    123,
    "1.2",
    "+1",
    "-0",
    "01",
    " 1",
    "1\n",
    "1e3",
    null,
  ]) {
    throws(() => InrMoney.fromWire("INR", value), TypeError);
  }
  throws(() => InrMoney.fromWire("USD", "1"), TypeError);
  throws(() => InrMoney.fromWire("INR", "9223372036854775808"), RangeError);
  throws(
    () =>
      InrMoney.fromWire("INR", "9223372036854775807").add(
        InrMoney.fromWire("INR", "1"),
      ),
    RangeError,
  );
});
