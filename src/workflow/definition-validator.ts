import { isPlatformId } from "../platform/platform-id.js";
import {
  CommandFailure,
  objectInput,
  type CommandInput,
} from "../platform/protected-commands.js";
import type { CommandCaller } from "../platform/business-access.js";

type Correlation = "record" | "workflow";

export interface BuilderEvent {
  readonly state: "available" | "internal" | "retired";
  readonly correlations: readonly Correlation[];
}
export interface BuilderCommand {
  readonly allowedCallers: readonly CommandCaller[];
  readonly designPermission: string;
  readonly canFail: boolean;
  readonly opens?: readonly string[];
  readonly closes?: readonly string[];
  readonly emits?: readonly string[];
  parse(input: unknown): CommandInput;
}
export interface WorkflowCatalogue {
  readonly events: ReadonlyMap<string, BuilderEvent>;
  readonly commands: ReadonlyMap<string, BuilderCommand>;
}

type CommandNode = {
  kind: "command";
  key: string;
  commandId: string;
  input: CommandInput;
  fields: readonly string[];
  binding?: string;
  onSuccess: string;
  onFailure?: string;
};
type WaitNode = {
  kind: "wait";
  key: string;
  eventId: string;
  correlation: Correlation;
  binding?: string;
  timeoutSeconds: number;
  onMatch: string;
  onTimeout: string;
};
type Terminal =
  | { kind: "end"; key: string }
  | { kind: "handoff"; key: string; queue: "operations-review" };
type Fork = {
  kind: "fork";
  key: string;
  branches: readonly string[];
  join: string;
};
type Join = { kind: "join"; key: string; fork: string; next: string };
type Node = CommandNode | WaitNode | Terminal | Fork | Join;

export interface CompiledWorkflow {
  readonly trigger: string;
  readonly entry: string;
  readonly nodes: readonly Node[];
  readonly emits: readonly string[];
}

function invalid(code = "WORKFLOW_DEFINITION_INVALID"): never {
  throw new CommandFailure(422, code);
}

function ownKeys(input: Record<string, unknown>, allowed: readonly string[]) {
  if (Object.keys(input).some((key) => !allowed.includes(key))) invalid();
}

function stepKey(value: unknown) {
  if (typeof value !== "string" || !/^[a-z][a-z0-9_-]{0,63}$/u.test(value))
    return invalid();
  return value;
}

function availableEvent(catalogue: WorkflowCatalogue, value: unknown) {
  if (
    typeof value !== "string" ||
    !/^[a-z][a-z0-9.-]+@[1-9][0-9]*$/u.test(value) ||
    catalogue.events.get(value)?.state !== "available"
  )
    return invalid("WORKFLOW_EVENT_UNAVAILABLE");
  return value;
}

function parseNode(raw: unknown, catalogue: WorkflowCatalogue): Node {
  const input = objectInput(raw);
  const key = stepKey(input.key);
  switch (input.kind) {
    case "command": {
      ownKeys(input, [
        "kind",
        "key",
        "commandId",
        "input",
        "fields",
        "binding",
        "onSuccess",
        "onFailure",
      ]);
      const { commandId, fields = [] } = input;
      if (
        typeof commandId !== "string" ||
        !/^[a-z][a-z0-9.-]+@[1-9][0-9]*$/u.test(commandId)
      )
        return invalid();
      const command = catalogue.commands.get(commandId);
      if (!command?.allowedCallers.includes("workflow"))
        return invalid("WORKFLOW_COMMAND_UNAVAILABLE");
      if (
        !Array.isArray(fields) ||
        fields.length > 32 ||
        !fields.every(isPlatformId) ||
        new Set(fields).size !== fields.length ||
        command.canFail !== Object.hasOwn(input, "onFailure")
      )
        return invalid();
      const hasObligation = Boolean(
        command.opens?.length || command.closes?.length,
      );
      if (hasObligation && input.binding === undefined) return invalid();
      return {
        kind: "command",
        key,
        commandId,
        input: command.parse(input.input),
        fields: [...fields].sort(),
        ...(input.binding === undefined
          ? {}
          : { binding: stepKey(input.binding) }),
        onSuccess: stepKey(input.onSuccess),
        ...(command.canFail ? { onFailure: stepKey(input.onFailure) } : {}),
      };
    }
    case "wait": {
      ownKeys(input, [
        "kind",
        "key",
        "eventId",
        "correlation",
        "binding",
        "timeoutSeconds",
        "onMatch",
        "onTimeout",
      ]);
      const eventId = availableEvent(catalogue, input.eventId);
      const { correlation, timeoutSeconds } = input;
      if (
        (correlation !== "record" && correlation !== "workflow") ||
        !catalogue.events.get(eventId)!.correlations.includes(correlation) ||
        typeof timeoutSeconds !== "number" ||
        !Number.isInteger(timeoutSeconds) ||
        timeoutSeconds < 1 ||
        timeoutSeconds > 604800
      )
        return invalid();
      if ((correlation === "record") !== Object.hasOwn(input, "binding"))
        return invalid();
      return {
        kind: "wait",
        key,
        eventId,
        correlation,
        ...(input.binding === undefined
          ? {}
          : { binding: stepKey(input.binding) }),
        timeoutSeconds,
        onMatch: stepKey(input.onMatch),
        onTimeout: stepKey(input.onTimeout),
      };
    }
    case "fork": {
      ownKeys(input, ["kind", "key", "branches", "join"]);
      if (
        !Array.isArray(input.branches) ||
        input.branches.length < 2 ||
        input.branches.length > 8
      )
        return invalid();
      const branches = input.branches.map(stepKey);
      if (new Set(branches).size !== branches.length) return invalid();
      return { kind: "fork", key, branches, join: stepKey(input.join) };
    }
    case "join":
      ownKeys(input, ["kind", "key", "fork", "next"]);
      return {
        kind: "join",
        key,
        fork: stepKey(input.fork),
        next: stepKey(input.next),
      };
    case "end":
      ownKeys(input, ["kind", "key"]);
      return { kind: "end", key };
    case "handoff":
      ownKeys(input, ["kind", "key", "queue"]);
      if (input.queue !== "operations-review") return invalid();
      return { kind: "handoff", key, queue: input.queue };
    default:
      return invalid();
  }
}

export function compileWorkflow(
  raw: unknown,
  catalogue: WorkflowCatalogue,
): CompiledWorkflow {
  const input = objectInput(raw);
  ownKeys(input, ["trigger", "entry", "nodes"]);
  const trigger = availableEvent(catalogue, input.trigger);
  const entry = stepKey(input.entry);
  if (
    !Array.isArray(input.nodes) ||
    !input.nodes.length ||
    input.nodes.length > 64
  )
    return invalid();
  const nodes = input.nodes.map((node: unknown) => parseNode(node, catalogue));
  const indexed = new Map(nodes.map((node) => [node.key, node]));
  const bindings = new Set(
    nodes.flatMap((node) =>
      node.kind === "command" && node.binding ? [node.binding] : [],
    ),
  );
  if (
    nodes.some(
      (node) =>
        node.kind === "wait" &&
        node.correlation === "record" &&
        (!node.binding || !bindings.has(node.binding)),
    )
  )
    return invalid();
  if (indexed.size !== nodes.length || !indexed.has(entry)) return invalid();
  const active = new Set<string>();
  const visited = new Set<string>();
  const matched = new Set<string>();
  const emits = new Set<string>();
  const lanes = new Map<string, string>();
  walk(entry, new Set(), []);
  if (visited.size !== nodes.length) return invalid();
  return { trigger, entry, nodes, emits: [...emits].sort() };

  function walk(
    key: string,
    obligations: Set<string>,
    route: readonly {
      fork: string;
      branch: string;
      join: string;
      obligations: string;
    }[],
  ): void {
    if (active.has(key)) return invalid("WORKFLOW_GRAPH_CYCLE");
    const node = indexed.get(key);
    if (!node) return invalid();
    const lane = route.at(-1);
    const normalized = JSON.stringify([...obligations].sort());
    if (node.kind === "join") {
      if (
        !lane ||
        lane.fork !== node.fork ||
        lane.join !== node.key ||
        lane.obligations !== normalized
      )
        return invalid("WORKFLOW_PARALLEL_JOIN_INVALID");
      visited.add(node.key);
      active.add(node.key);
      walk(node.next, obligations, route.slice(0, -1));
      active.delete(node.key);
      return;
    }
    const owner = JSON.stringify(route.map((item) => [item.fork, item.branch]));
    if (lanes.has(key) && lanes.get(key) !== owner)
      return invalid("WORKFLOW_PARALLEL_JOIN_INVALID");
    lanes.set(key, owner);
    const state = JSON.stringify([key, normalized, owner]);
    if (matched.has(state)) return;
    if (matched.size >= 512) return invalid("WORKFLOW_GRAPH_LIMIT");
    matched.add(state);
    visited.add(key);
    active.add(key);
    switch (node.kind) {
      case "command": {
        const declared = catalogue.commands.get(node.commandId)!;
        const success = new Set(obligations);
        for (const obligation of declared.closes ?? [])
          success.delete(JSON.stringify([node.binding, obligation]));
        for (const obligation of declared.opens ?? []) {
          const identity = JSON.stringify([node.binding, obligation]);
          if (success.has(identity))
            return invalid("WORKFLOW_OBLIGATION_DUPLICATE");
          success.add(identity);
        }
        for (const eventId of declared.emits ?? [])
          emits.add(availableEvent(catalogue, eventId));
        walk(node.onSuccess, success, route);
        if (node.onFailure) walk(node.onFailure, obligations, route);
        break;
      }
      case "wait":
        walk(node.onMatch, obligations, route);
        walk(node.onTimeout, obligations, route);
        break;
      case "fork": {
        const join = indexed.get(node.join);
        if (join?.kind !== "join" || join.fork !== node.key)
          return invalid("WORKFLOW_PARALLEL_JOIN_INVALID");
        for (const branch of node.branches) {
          walk(branch, obligations, [
            ...route,
            {
              fork: node.key,
              branch,
              join: node.join,
              obligations: normalized,
            },
          ]);
        }
        break;
      }
      case "end":
        if (lane) return invalid("WORKFLOW_PARALLEL_JOIN_INVALID");
        if (obligations.size) return invalid("WORKFLOW_OBLIGATION_OPEN");
        break;
      case "handoff":
        break;
    }
    active.delete(key);
  }
}

export function checkAutomaticRecursion(
  candidate: Pick<CompiledWorkflow, "trigger" | "emits">,
  published: readonly Pick<CompiledWorkflow, "trigger" | "emits">[],
) {
  const subscribers = new Map<string, string[]>();
  for (const workflow of published) {
    const outcomes = subscribers.get(workflow.trigger) ?? [];
    outcomes.push(...workflow.emits);
    subscribers.set(workflow.trigger, outcomes);
  }
  const next = [...candidate.emits];
  const seen = new Set<string>();
  for (let index = 0; index < next.length; index++) {
    const event = next[index]!;
    if (event === candidate.trigger) return invalid("WORKFLOW_EVENT_RECURSION");
    if (seen.has(event)) continue;
    if (seen.size >= 1024) return invalid("WORKFLOW_GRAPH_LIMIT");
    seen.add(event);
    next.push(...(subscribers.get(event) ?? []));
  }
}
