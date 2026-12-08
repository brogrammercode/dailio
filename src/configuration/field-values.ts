import { InrMoney } from "../platform/money.js";
import { CommandFailure, objectInput } from "../platform/protected-commands.js";

export const simpleFieldKinds = [
  "short-text",
  "long-text",
  "integer",
  "decimal",
  "money",
  "date",
  "time",
  "boolean",
  "url",
] as const;

export type SimpleFieldKind = (typeof simpleFieldKinds)[number];
export type ScalarFieldValue =
  string | boolean | { currency: "INR"; minorUnits: string };

export interface FieldRules {
  readonly required: boolean;
  readonly requiredIn: readonly string[];
  readonly unique: boolean;
  readonly defaultValue?: ScalarFieldValue;
}

export function rejectField(): never {
  throw new CommandFailure(422, "VALIDATION_FAILED");
}

export function fieldValue(kind: string, raw: unknown): ScalarFieldValue {
  if (kind === "boolean") return typeof raw === "boolean" ? raw : rejectField();
  if (kind === "money") {
    const amount = objectInput(raw);
    if (Object.keys(amount).length !== 2) return rejectField();
    try {
      return InrMoney.fromWire(amount.currency, amount.minorUnits).toWire();
    } catch (error) {
      if (error instanceof TypeError || error instanceof RangeError)
        return rejectField();
      throw error;
    }
  }
  if (typeof raw !== "string" || raw.includes("\0")) return rejectField();
  switch (kind) {
    case "short-text":
    case "long-text": {
      const text = raw.trim();
      if (!text || text.length > (kind === "short-text" ? 256 : 4096))
        return rejectField();
      return text;
    }
    case "integer":
      return /^(?:0|-?[1-9][0-9]{0,17})(?![\s\S])/u.test(raw)
        ? raw
        : rejectField();
    case "decimal":
      if (!/^-?(?:0|[1-9][0-9]{0,17})(?:\.[0-9]{1,6})?(?![\s\S])/u.test(raw))
        return rejectField();
      const normalized = raw.includes(".")
        ? raw.replace(/0+$/u, "").replace(/\.$/u, "")
        : raw;
      return normalized === "-0" ? "0" : normalized;
    case "date": {
      if (!/^[1-9][0-9]{3}-[0-9]{2}-[0-9]{2}(?![\s\S])/u.test(raw))
        return rejectField();
      const time = Date.parse(raw + "T00:00:00Z");
      if (
        !Number.isFinite(time) ||
        new Date(time).toISOString().slice(0, 10) !== raw
      )
        return rejectField();
      return raw;
    }
    case "time":
      return /^(?:[01][0-9]|2[0-3]):[0-5][0-9](?![\s\S])/u.test(raw)
        ? raw
        : rejectField();
    case "url":
      if (raw.length > 2048 || /[\u0000-\u0020\u007f]/u.test(raw))
        return rejectField();
      try {
        const url = new URL(raw);
        if (
          !["https:", "http:"].includes(url.protocol) ||
          url.username ||
          url.password
        )
          return rejectField();
        if (url.href.length > 2048) return rejectField();
        return url.href;
      } catch (error) {
        if (error instanceof TypeError) return rejectField();
        throw error;
      }
    default:
      return rejectField();
  }
}
