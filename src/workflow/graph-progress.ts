import {
  lockWorkflowWaits,
  openGraphWait,
  settleGraphWait,
} from "./wait-store.js";
import type { BusinessTransaction } from "../platform/business-transaction.js";
import { allocatePlatformId } from "../platform/id-allocator.js";
import type { CompiledWorkflow } from "./definition-validator.js";

type Lane = { fork: string; branch: string };
export type StepResult = "success" | "failure";
type Route = readonly Lane[];

export interface GraphState {
  ready: Record<string, Route>;
  waiting: Record<string, Route>;
  handoffs: Record<string, Route>;
  arrivals: Record<string, string[]>;
  decisions: Record<string, { outcome: StepResult; effectId: string }>;
  ended: boolean;
}
interface GraphCheckpoint {
  definition: CompiledWorkflow;
  state: GraphState;
  jobs: Record<string, string>;
  bindings: Record<string, string>;
}

export class GraphProgressConflict extends Error {
  constructor() {
    super("Workflow graph progress conflicts with the current node");
  }
}

export function initialGraphState(definition: CompiledWorkflow): GraphState {
  const state: GraphState = {
    ready: Object.create(null),
    waiting: Object.create(null),
    handoffs: Object.create(null),
    arrivals: Object.create(null),
    decisions: Object.create(null),
    ended: false,
  };
  enter(definition, state, definition.entry, []);
  return state;
}

function enter(
  definition: CompiledWorkflow,
  state: GraphState,
  key: string,
  route: Route,
) {
  const node = definition.nodes.find((candidate) => candidate.key === key);
  if (!node) throw new GraphProgressConflict();
  switch (node.kind) {
    case "command":
      if (
        Object.hasOwn(state.ready, key) ||
        Object.hasOwn(state.decisions, key)
      )
        throw new GraphProgressConflict();
      state.ready[key] = route;
      break;
    case "wait":
      state.waiting[key] = route;
      break;
    case "handoff":
      state.handoffs[key] = route;
      break;
    case "fork":
      for (const branch of node.branches)
        enter(definition, state, branch, [...route, { fork: key, branch }]);
      break;
    case "join": {
      const lane = route.at(-1);
      const fork = definition.nodes.find(
        (candidate) => candidate.key === node.fork,
      );
      if (lane?.fork !== node.fork || fork?.kind !== "fork")
        throw new GraphProgressConflict();
      const arrived = Object.hasOwn(state.arrivals, key)
        ? state.arrivals[key]!
        : [];
      if (arrived.includes(lane.branch)) throw new GraphProgressConflict();
      arrived.push(lane.branch);
      state.arrivals[key] = arrived;
      if (arrived.length === fork.branches.length)
        enter(definition, state, node.next, route.slice(0, -1));
      break;
    }
    case "end":
      state.ended = true;
      break;
  }
}

export function advanceGraphCommand(
  definition: CompiledWorkflow,
  state: GraphState,
  key: string,
  outcome: StepResult,
  effectId: string,
) {
  if (!Object.hasOwn(state.ready, key)) throw new GraphProgressConflict();
  const node = definition.nodes.find((candidate) => candidate.key === key);
  if (node?.kind !== "command") throw new GraphProgressConflict();
  const next = outcome === "success" ? node.onSuccess : node.onFailure;
  if (!next) throw new GraphProgressConflict();
  const route = state.ready[key]!;
  delete state.ready[key];
  state.decisions[key] = { outcome, effectId };
  enter(definition, state, next, route);
}

export async function startGraphProgress(
  tx: BusinessTransaction,
  runId: string,
  definition: CompiledWorkflow,
  bindings: Record<string, string>,
) {
  await lockWorkflowWaits(tx);
  const jobs = Object.create(null) as Record<string, string>;
  for (const node of definition.nodes)
    if (node.kind === "command") jobs[node.key] = await allocatePlatformId(tx);
  const state = initialGraphState(definition);
  await settleReadyWaits(tx, runId, { definition, state, jobs, bindings });
  await tx.query(
    `INSERT INTO op.workflow_graph_progress(business_id,run_id,definition,state,jobs,bindings)
     VALUES ($1,$2,$3::jsonb,$4::jsonb,$5::jsonb,$6::jsonb)`,
    [
      tx.businessId,
      runId,
      JSON.stringify(definition),
      JSON.stringify(state),
      JSON.stringify(jobs),
      JSON.stringify(bindings),
    ],
  );
  await scheduleReady(tx, runId, Object.keys(state.ready), jobs);
  await finishIfTerminal(tx, runId, state);
}

async function readGraph(
  tx: BusinessTransaction,
  runId: string,
  lock: boolean,
) {
  return (
    await tx.query<GraphCheckpoint>(
      "SELECT definition,state,jobs,bindings FROM op.workflow_graph_progress WHERE business_id=$1 AND run_id=$2" +
        (lock ? " FOR UPDATE" : ""),
      [tx.businessId, runId],
    )
  ).rows[0];
}

export async function graphAllowsStep(
  tx: BusinessTransaction,
  runId: string,
  key: string,
  jobId: string,
  input?: object,
) {
  const checkpoint = await readGraph(tx, runId, false);
  if (!checkpoint) return true;
  const node = checkpoint.definition.nodes.find((value) => value.key === key);
  if (
    node?.kind !== "command" ||
    !input ||
    !(
      Object.hasOwn(checkpoint.state.ready, key) ||
      Object.hasOwn(checkpoint.state.decisions, key)
    ) ||
    checkpoint.jobs[key] !== jobId
  )
    return false;
  const compared = await tx.query<{ matches: boolean }>(
    "SELECT $1::jsonb=$2::jsonb AS matches",
    [JSON.stringify(node.input), JSON.stringify(input)],
  );
  return compared.rows[0]?.matches === true;
}

export async function checkpointGraphStep(
  tx: BusinessTransaction,
  runId: string,
  key: string,
  outcome: StepResult,
  effectId: string,
) {
  await lockWorkflowWaits(tx);
  const checkpoint = await readGraph(tx, runId, true);
  if (!checkpoint) return;
  const { state, definition, jobs } = checkpoint;
  const previouslyReady = new Set(Object.keys(state.ready));
  advanceGraphCommand(definition, state, key, outcome, effectId);
  await tx.query(
    `INSERT INTO op.workflow_graph_decisions (business_id,run_id,node_key,step_id,outcome)
     VALUES ($1,$2,$3,$4,$5)`,
    [tx.businessId, runId, key, effectId, outcome],
  );
  await settleReadyWaits(tx, runId, checkpoint);
  await saveGraphState(tx, runId, state);
  await scheduleReady(
    tx,
    runId,
    Object.keys(state.ready).filter((node) => !previouslyReady.has(node)),
    jobs,
  );
  await finishIfTerminal(tx, runId, state);
}

export async function reconcileGraphWaits(
  tx: BusinessTransaction,
  runId: string,
) {
  const checkpoint = await readGraph(tx, runId, true);
  if (!checkpoint) return;
  const before = new Set(Object.keys(checkpoint.state.ready));
  if (!(await settleReadyWaits(tx, runId, checkpoint))) return;
  await saveGraphState(tx, runId, checkpoint.state);
  await scheduleReady(
    tx,
    runId,
    Object.keys(checkpoint.state.ready).filter((key) => !before.has(key)),
    checkpoint.jobs,
  );
  await finishIfTerminal(tx, runId, checkpoint.state);
}

async function saveGraphState(
  tx: BusinessTransaction,
  runId: string,
  state: GraphState,
) {
  await tx.query(
    "UPDATE op.workflow_graph_progress SET state=$3::jsonb WHERE business_id=$1 AND run_id=$2",
    [tx.businessId, runId, JSON.stringify(state)],
  );
}

async function settleReadyWaits(
  tx: BusinessTransaction,
  runId: string,
  checkpoint: GraphCheckpoint,
) {
  const { state, definition, bindings } = checkpoint;
  const scanned = new Set<string>();
  let changed = false;
  while (Object.keys(state.waiting).some((key) => !scanned.has(key))) {
    for (const key of Object.keys(state.waiting).sort()) {
      if (scanned.has(key)) continue;
      scanned.add(key);
      const node = definition.nodes.find((value) => value.key === key);
      if (node?.kind !== "wait") throw new GraphProgressConflict();
      const correlated =
        node.correlation === "workflow" ? runId : bindings[node.binding ?? ""];
      if (!correlated) throw new GraphProgressConflict();
      await openGraphWait(tx, runId, node, correlated);
      const outcome = await settleGraphWait(tx, runId, key);
      if (!outcome) continue;
      const route = state.waiting[key]!;
      delete state.waiting[key];
      enter(
        definition,
        state,
        outcome === "matched" ? node.onMatch : node.onTimeout,
        route,
      );
      changed = true;
    }
  }
  return changed;
}

async function scheduleReady(
  tx: BusinessTransaction,
  runId: string,
  keys: readonly string[],
  jobs: Record<string, string>,
) {
  for (const key of [...keys].sort()) {
    const jobId = jobs[key];
    if (!jobId) throw new GraphProgressConflict();
    await tx.query(
      `INSERT INTO op.workflow_jobs(id,business_id,run_id,occurrence_key,due_at)
       VALUES ($1,$2,$3,$4,clock_timestamp()) ON CONFLICT DO NOTHING`,
      [jobId, tx.businessId, runId, "graph-step:" + key],
    );
  }
}

async function finishIfTerminal(
  tx: BusinessTransaction,
  runId: string,
  state: GraphState,
) {
  if (
    !state.ended ||
    Object.keys(state.ready).length ||
    Object.keys(state.waiting).length ||
    Object.keys(state.handoffs).length
  )
    return;
  // Opening tasks serializes on the same run row before selecting their roster.
  const openRun = await tx.query(
    "SELECT id FROM op.workflow_runs WHERE business_id=$1 AND id=$2 AND finished_at IS NULL FOR UPDATE",
    [tx.businessId, runId],
  );
  if (!openRun.rowCount) return;
  const openTasks = await tx.query(
    "SELECT 1 FROM op.workflow_tasks WHERE business_id=$1 AND run_id=$2 AND status IN ('open','claimed') LIMIT 1",
    [tx.businessId, runId],
  );
  if (openTasks.rowCount) return;
  await tx.query(
    "UPDATE op.workflow_runs SET finished_at=clock_timestamp() WHERE business_id=$1 AND id=$2 AND finished_at IS NULL",
    [tx.businessId, runId],
  );
}
