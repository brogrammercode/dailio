import { isPlatformId } from "../platform/platform-id.js";
import { objectInput } from "../platform/protected-commands.js";
import {
  fieldValue,
  rejectField,
  type ScalarFieldValue,
} from "./field-values.js";

type ValueType = "decimal" | "money" | "date" | "boolean";
export type CalculationValue = { type: ValueType; value: ScalarFieldValue };
type Aggregate = "count" | "sum" | "min" | "max";
type Binary =
  | "add"
  | "subtract"
  | "multiply"
  | "divide"
  | "days-between"
  | "equals"
  | "less-than";

export type Expression =
  | { kind: "literal"; literal: CalculationValue }
  | { kind: "field"; id: string }
  | {
      kind: "aggregate";
      operation: Aggregate;
      relationshipId: string;
      fieldId?: string;
    }
  | { kind: "binary"; operation: Binary; left: Expression; right: Expression }
  | { kind: "if"; condition: Expression; yes: Expression; no: Expression };

export type CalculationOutcome =
  | { status: "value"; result: CalculationValue }
  | { status: "missing" | "invalid" | "limit" };

type MaybeValue = CalculationValue | undefined;

export function parseCalculation(input: unknown): Expression {
  let remaining = 48;
  return visit(input, 0);

  function visit(raw: unknown, depth: number): Expression {
    if (depth > 8 || --remaining < 0) return rejectField();
    const node = objectInput(raw);
    const { kind, operation } = node;
    switch (kind) {
      case "literal": {
        if (
          Object.keys(node).length !== 3 ||
          (node.type !== "decimal" &&
            node.type !== "money" &&
            node.type !== "date" &&
            node.type !== "boolean")
        )
          return rejectField();
        return {
          kind,
          literal: {
            type: node.type,
            value: fieldValue(node.type, node.value),
          },
        };
      }
      case "field":
        if (Object.keys(node).length !== 2 || !isPlatformId(node.id))
          return rejectField();
        return { kind, id: node.id };
      case "aggregate":
        if (!isPlatformId(node.relationshipId)) return rejectField();
        if (operation === "count" && Object.keys(node).length === 3)
          return { kind, operation, relationshipId: node.relationshipId };
        if (
          (operation === "sum" || operation === "min" || operation === "max") &&
          Object.keys(node).length === 4 &&
          isPlatformId(node.fieldId)
        )
          return {
            kind,
            operation,
            relationshipId: node.relationshipId,
            fieldId: node.fieldId,
          };
        return rejectField();
      case "binary":
        if (
          Object.keys(node).length !== 4 ||
          (operation !== "add" &&
            operation !== "subtract" &&
            operation !== "multiply" &&
            operation !== "divide" &&
            operation !== "days-between" &&
            operation !== "equals" &&
            operation !== "less-than")
        )
          return rejectField();
        return {
          kind,
          operation,
          left: visit(node.left, depth + 1),
          right: visit(node.right, depth + 1),
        };
      case "if":
        if (Object.keys(node).length !== 4) return rejectField();
        return {
          kind,
          condition: visit(node.condition, depth + 1),
          yes: visit(node.yes, depth + 1),
          no: visit(node.no, depth + 1),
        };
      default:
        return rejectField();
    }
  }
}

export interface CalculationSource {
  canRead(id: string): Promise<boolean>;
  field(id: string): Promise<MaybeValue>;
  related(
    relationshipId: string,
    fieldId?: string,
  ): Promise<readonly CalculationValue[] | undefined>;
}

class CalculationFault extends Error {
  constructor(readonly status: "invalid" | "limit") {
    super(status);
  }
}
const scale = 1_000_000n;
const decimalMagnitude = 10n ** 24n;

function numeric(value: CalculationValue): bigint {
  if (value.type === "money" && typeof value.value === "object")
    return BigInt(value.value.minorUnits);
  if (value.type !== "decimal") throw new CalculationFault("invalid");
  const text = String(value.value);
  const [whole, fraction = ""] = text.replace(/^-/u, "").split(".");
  const scaled = BigInt(whole!) * scale + BigInt(fraction.padEnd(6, "0"));
  return text.startsWith("-") ? -scaled : scaled;
}

function resultNumber(
  type: "decimal" | "money",
  value: bigint,
): CalculationValue {
  if (type === "money") {
    if (
      value > 9_223_372_036_854_775_807n ||
      value < -9_223_372_036_854_775_808n
    )
      throw new CalculationFault("invalid");
    return { type, value: { currency: "INR", minorUnits: String(value) } };
  }
  const absolute = value < 0n ? -value : value;
  if (absolute >= decimalMagnitude) throw new CalculationFault("invalid");
  const remainder = String(absolute % scale)
    .padStart(6, "0")
    .replace(/0+$/u, "");
  return {
    type,
    value:
      (value < 0n ? "-" : "") +
      String(absolute / scale) +
      (remainder ? "." + remainder : ""),
  };
}

function compare(left: CalculationValue, right: CalculationValue): number {
  if (left.type !== right.type) throw new CalculationFault("invalid");
  if (left.type === "decimal" || left.type === "money") {
    const a = numeric(left),
      b = numeric(right);
    return a === b ? 0 : a < b ? -1 : 1;
  }
  return left.value === right.value
    ? 0
    : String(left.value) < String(right.value)
      ? -1
      : 1;
}

function binary(
  operation: Binary,
  left: CalculationValue,
  right: CalculationValue,
): CalculationValue {
  if (!binaryType(operation, left.type, right.type))
    throw new CalculationFault("invalid");
  if (operation === "equals" || operation === "less-than")
    return {
      type: "boolean",
      value:
        operation === "equals"
          ? compare(left, right) === 0
          : compare(left, right) < 0,
    };
  if (operation === "days-between")
    return resultNumber(
      "decimal",
      BigInt(
        (Date.parse(String(right.value)) - Date.parse(String(left.value))) /
          86_400_000,
      ) * scale,
    );
  const a = numeric(left),
    b = numeric(right);
  if (operation === "add" || operation === "subtract")
    return resultNumber(
      left.type === "money" ? "money" : "decimal",
      operation === "add" ? a + b : a - b,
    );
  const dividend = operation === "multiply" ? a * b : a * scale;
  const divisor = operation === "multiply" ? scale : b;
  if (divisor === 0n || dividend % divisor !== 0n)
    throw new CalculationFault("invalid");
  return resultNumber("decimal", dividend / divisor);
}

function binaryType(
  operation: Binary,
  left: ValueType,
  right: ValueType,
): ValueType | undefined {
  if (left !== right) return undefined;
  if (operation === "equals") return "boolean";
  if (operation === "less-than")
    return left === "boolean" ? undefined : "boolean";
  if (operation === "days-between")
    return left === "date" ? "decimal" : undefined;
  if (
    left === "decimal" ||
    (left === "money" && (operation === "add" || operation === "subtract"))
  )
    return left;
  return undefined;
}

export function calculationInputType(kind: string): ValueType | undefined {
  if (kind === "integer") return "decimal";
  if (
    kind === "decimal" ||
    kind === "money" ||
    kind === "date" ||
    kind === "boolean"
  )
    return kind;
  return undefined;
}

export async function inferCalculationType(
  expression: Expression,
  source: {
    field(id: string): Promise<ValueType | undefined>;
    related(
      relationshipId: string,
      fieldId?: string,
    ): Promise<ValueType | undefined>;
  },
): Promise<ValueType> {
  switch (expression.kind) {
    case "literal":
      return expression.literal.type;
    case "field":
      return (await source.field(expression.id)) ?? rejectField();
    case "aggregate": {
      const type = await source.related(
        expression.relationshipId,
        expression.fieldId,
      );
      return type === "decimal" || type === "money" ? type : rejectField();
    }
    case "binary": {
      const left = await inferCalculationType(expression.left, source);
      const right = await inferCalculationType(expression.right, source);
      return binaryType(expression.operation, left, right) ?? rejectField();
    }
    case "if": {
      if (
        (await inferCalculationType(expression.condition, source)) !== "boolean"
      )
        return rejectField();
      const type = await inferCalculationType(expression.yes, source);
      return type === (await inferCalculationType(expression.no, source))
        ? type
        : rejectField();
    }
  }
}

export async function calculate(
  fieldId: string,
  expressions: ReadonlyMap<string, Expression>,
  source: CalculationSource,
): Promise<CalculationOutcome> {
  const stack = new Set<string>();
  let remaining = 128;
  try {
    const result = await field(fieldId);
    return result ? { status: "value", result } : { status: "missing" };
  } catch (error) {
    if (error instanceof CalculationFault) return { status: error.status };
    throw error;
  }

  async function field(id: string): Promise<MaybeValue> {
    if (stack.has(id)) throw new CalculationFault("invalid");
    const expression = expressions.get(id);
    // Even a derived input requires the current field grant.
    if (!(await source.canRead(id))) return undefined;
    if (!expression) return source.field(id);
    stack.add(id);
    try {
      return await visit(expression);
    } finally {
      stack.delete(id);
    }
  }

  async function visit(node: Expression): Promise<MaybeValue> {
    if (--remaining < 0) throw new CalculationFault("limit");
    switch (node.kind) {
      case "literal":
        return node.literal;
      case "field":
        return field(node.id);
      case "if": {
        const condition = await visit(node.condition);
        if (!condition) return undefined;
        if (condition.type !== "boolean") throw new CalculationFault("invalid");
        return visit(condition.value ? node.yes : node.no);
      }
      case "binary": {
        const left = await visit(node.left);
        const right = await visit(node.right);
        return left && right ? binary(node.operation, left, right) : undefined;
      }
      case "aggregate": {
        const values = await source.related(node.relationshipId, node.fieldId);
        if (!values) return undefined;
        if (values.length > 32) throw new CalculationFault("limit");
        if (node.operation === "count")
          return resultNumber("decimal", BigInt(values.length) * scale);
        const first = values[0];
        if (!first) return undefined;
        if (first.type !== "decimal" && first.type !== "money")
          throw new CalculationFault("invalid");
        if (node.operation === "sum") {
          let sum = 0n;
          for (const value of values) {
            if (value.type !== first.type)
              throw new CalculationFault("invalid");
            sum += numeric(value);
          }
          return resultNumber(first.type, sum);
        }
        const choose = node.operation === "min" ? -1 : 1;
        return values.reduce(
          (best, value) => (compare(value, best) === choose ? value : best),
          first,
        );
      }
    }
  }
}
