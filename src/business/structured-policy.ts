export interface PolicyFacts {
  readonly actorTeams?: readonly string[];
  readonly actorCapacities?: readonly string[];
  readonly resourceOwnedByActor?: boolean;
  readonly resourceAssignedToActor?: boolean;
  readonly resourceStatus?: string;
  readonly resourceMinorUnits?: bigint;
  readonly localWeekday?: number;
  readonly localMinute?: number;
}

export interface PolicyRule {
  readonly effect: string;
  readonly condition: unknown;
}

type Match = true | false | "unresolved";
type LeafValue = string | number | boolean | bigint | readonly string[];
const factKinds = {
  actorTeams: "set",
  actorCapacities: "set",
  resourceOwnedByActor: "boolean",
  resourceAssignedToActor: "boolean",
  resourceStatus: "string",
  resourceMinorUnits: "bigint",
  localWeekday: "number",
  localMinute: "number",
} as const satisfies Record<keyof PolicyFacts, string>;

export function checkPolicyRules(
  rules: readonly PolicyRule[],
  facts: PolicyFacts,
): "allowed" | "denied" | "incomplete" {
  let denied = false;
  let hasAllow = false;
  let matchedAllow = false;
  let budget = 128;
  for (const rule of rules) {
    const matched = visit(rule.condition, 0);
    if (
      matched === "unresolved" ||
      (rule.effect !== "allow" && rule.effect !== "deny")
    )
      return "incomplete";
    if (rule.effect === "deny" && matched) denied = true;
    if (rule.effect === "allow") {
      hasAllow = true;
      matchedAllow ||= matched;
    }
  }
  return denied || (hasAllow && !matchedAllow) ? "denied" : "allowed";

  function visit(input: unknown, depth: number): Match {
    if (--budget < 0 || depth > 6 || !input || typeof input !== "object")
      return "unresolved";
    const node = input as Record<string, unknown>;
    if (node.kind === "all" || node.kind === "any") {
      if (
        !Array.isArray(node.items) ||
        node.items.length === 0 ||
        node.items.length > 32
      )
        return "unresolved";
      const evaluations = node.items.map((item) => visit(item, depth + 1));
      if (evaluations.some((value) => value === "unresolved"))
        return "unresolved";
      return node.kind === "all"
        ? evaluations.every(Boolean)
        : evaluations.some(Boolean);
    }
    if (
      node.kind !== "compare" ||
      typeof node.selector !== "string" ||
      !Object.hasOwn(factKinds, node.selector)
    ) {
      return "unresolved";
    }
    const selector = node.selector as keyof PolicyFacts;
    const fact = facts[selector];
    if (fact === undefined || fact === null) return "unresolved";
    return compare(fact, factKinds[selector], node.operator, node.value);
  }
}

function compare(
  fact: LeafValue,
  kind: string,
  operator: unknown,
  input: unknown,
): Match {
  if (kind === "set") {
    if (
      !Array.isArray(fact) ||
      typeof input !== "string" ||
      input.length > 200 ||
      operator !== "includes"
    )
      return "unresolved";
    return fact.includes(input);
  }

  let value: string | number | boolean | bigint;
  if (kind === "bigint") {
    if (
      typeof fact !== "bigint" ||
      typeof input !== "string" ||
      !/^(0|-?[1-9][0-9]{0,18})$/.test(input)
    )
      return "unresolved";
    value = BigInt(input);
  } else if (kind === "number") {
    if (
      typeof fact !== "number" ||
      typeof input !== "number" ||
      !Number.isSafeInteger(input)
    )
      return "unresolved";
    value = input;
  } else if (kind === "string") {
    if (
      typeof fact !== "string" ||
      typeof input !== "string" ||
      input.length > 200
    )
      return "unresolved";
    value = input;
  } else if (kind === "boolean") {
    if (typeof fact !== "boolean" || typeof input !== "boolean")
      return "unresolved";
    value = input;
  } else {
    return "unresolved";
  }

  if (operator === "equals") return fact === value;
  if (operator === "not-equals") return fact !== value;
  if (
    (typeof fact === "number" && typeof value === "number") ||
    (typeof fact === "bigint" && typeof value === "bigint")
  ) {
    if (operator === "at-least") return fact >= value;
    if (operator === "at-most") return fact <= value;
  }
  return "unresolved";
}
