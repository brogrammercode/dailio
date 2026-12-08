import { moduleReadiness } from "../configuration/module-readiness.js";
import {
  startGraphProgress,
  graphAllowsStep,
  checkpointGraphStep,
  type StepResult,
} from "./graph-progress.js";
import type { CompiledWorkflow } from "./definition-validator.js";
import { lockPublicationScopes } from "../platform/publication-locks.js";
import { createHash } from "node:crypto";
import {
  BusinessAuthorityResolver,
  type AuthorizedRecordFacts,
  type BusinessOperation,
  type ReadOnlyQueries,
  type VerifiedBusinessPrincipal,
} from "../business/business-authority-resolver.js";
import type { PolicyFacts } from "../business/structured-policy.js";
import {
  BusinessAccess,
  type BusinessAuthority,
} from "../platform/business-access.js";
import {
  withBusinessTransaction,
  withVerifiedBusinessContext,
  type BusinessTransaction,
} from "../platform/business-transaction.js";
import { allocatePlatformId } from "../platform/id-allocator.js";
import { isPlatformId } from "../platform/platform-id.js";
import type { PostgresPool } from "../platform/postgres-transaction.js";
import { queuePermissions } from "./work-queue.js";

export type WorkflowRecordReader = (
  sql: ReadOnlyQueries,
  businessId: string,
  resourceId: string,
) => Promise<AuthorizedRecordFacts | undefined>;

export interface WorkflowOperation extends BusinessOperation {
  readonly loadRecord: WorkflowRecordReader;
}

interface PublishedStep {
  step_key: string;
  parent_step_key: string | null;
  command_id: string;
  field_names: string[];
}

interface StepSnapshot extends PublishedStep {
  id: string;
  resource_id: string;
  permission: string;
  resource_kind: string;
  starting_user_id: string;
  workflow_version_id: string;
  actor_basis: PolicyFacts;
  completed_at: Date | null;
  finished_at: Date | null;
}

export class WorkflowAuthorityDenied extends Error {
  constructor() {
    super("Workflow authority is unavailable");
  }
}

export class WorkflowStartConflict extends Error {
  constructor() {
    super("Workflow start conflicts with an existing request");
  }
}

const startOperation: BusinessOperation = {
  permission: "workflow.runs.start",
  resourceKind: "workflow",
  requiresRecord: false,
  allowedCallers: ["operator", "workflow"],
};
const resumeRule = {
  permission: queuePermissions.claim,
  allowedCallers: ["workflow"],
} as const;
const currentClaim =
  "business_id = $1 AND id = $2 AND attempt = $3::bigint AND claimed_by = $4 AND status = 'claimed' AND lease_until > clock_timestamp()";

export class WorkflowAuthority {
  constructor(
    private readonly startPool: PostgresPool,
    private readonly workerPool: PostgresPool,
    private readonly operations: ReadonlyMap<string, WorkflowOperation>,
    private readonly resolver = new BusinessAuthorityResolver(startPool),
  ) {}

  async start(
    principal: VerifiedBusinessPrincipal,
    businessId: unknown,
    request: {
      versionId: string;
      key: string;
      targets: Readonly<Record<string, string>>;
    },
  ): Promise<{ runId: string }> {
    if (
      principal.active !== true ||
      !isPlatformId(principal.userId) ||
      !isPlatformId(businessId) ||
      !isPlatformId(request.versionId) ||
      !/^[A-Za-z0-9_-]{16,128}$/.test(request.key)
    )
      throw new WorkflowAuthorityDenied();
    const assignments = Object.entries(request.targets).sort(
      ([left], [right]) => left.localeCompare(right),
    );
    if (
      assignments.length > 64 ||
      assignments.some(
        ([key, value]) =>
          !/^[a-z][a-z0-9_-]{0,63}$/.test(key) || !isPlatformId(value),
      )
    ) {
      throw new WorkflowAuthorityDenied();
    }
    const targets = new Map(assignments);
    const keyDigest = hash(request.key);
    const inputDigest = hash(JSON.stringify([request.versionId, assignments]));
    return withVerifiedBusinessContext(
      this.startPool,
      { businessId, actorId: principal.userId, caller: principal.caller },
      async (tx) => {
        await tx.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [
          JSON.stringify([
            "op:workflow:start",
            businessId,
            principal.userId,
            keyDigest,
          ]),
        ]);
        if (
          !(
            await this.resolver.evaluateScoped(
              tx,
              principal,
              businessId,
              startOperation,
            )
          ).allowed
        )
          throw new WorkflowAuthorityDenied();
        const saved = (
          await tx.query<{ id: string; start_input_digest: string }>(
            "SELECT id,start_input_digest FROM op.workflow_runs WHERE business_id=$1 AND starting_user_id=$2 AND start_key_digest=$3",
            [businessId, principal.userId, keyDigest],
          )
        ).rows[0];
        if (saved) {
          if (saved.start_input_digest !== inputDigest)
            throw new WorkflowStartConflict();
          return { runId: saved.id };
        }

        const module = (
          await tx.query<{ module_id: string }>(
            `SELECT draft.module_id FROM op.workflow_definition_versions AS version
           JOIN op.workflow_graph_drafts AS draft ON draft.business_id=version.business_id AND draft.id=version.graph_draft_id
           WHERE version.business_id=$1 AND version.id=$2`,
            [businessId, request.versionId],
          )
        ).rows[0];
        // Publication holds module locks before workflow locks.
        if (module)
          await lockPublicationScopes(tx, businessId, "module", [
            module.module_id,
          ]);
        await lockPublicationScopes(tx, businessId, "workflow", [
          request.versionId,
        ]);
        const eligible = await tx.query<{ graph_draft_id: string | null }>(
          `SELECT version.id,version.graph_draft_id FROM op.workflow_definition_versions AS version
         JOIN op.businesses AS business ON business.id=version.business_id
         WHERE version.business_id=$1 AND version.id=$2 AND version.published_at IS NOT NULL
           AND version.superseded_at IS NULL AND business.status='active'`,
          [businessId, request.versionId],
        );
        if (eligible.rowCount !== 1) throw new WorkflowAuthorityDenied();
        let graph: CompiledWorkflow | undefined;
        const graphId = eligible.rows[0]?.graph_draft_id;
        if (graphId) {
          const activated = (
            await tx.query<{
              definition: CompiledWorkflow;
              module_id: string;
              module_revision: number;
            }>(
              `SELECT draft.definition,draft.module_id,active.revision AS module_revision FROM op.workflow_graph_drafts AS draft
             JOIN op.module_activations AS active ON active.business_id=draft.business_id AND active.module_id=draft.module_id
               AND active.revision=draft.module_revision AND active.disabled_at IS NULL
             WHERE draft.business_id=$1 AND draft.id=$2`,
              [businessId, graphId],
            )
          ).rows[0];
          if (
            !module ||
            activated?.module_id !== module.module_id ||
            !Object.values(
              await moduleReadiness(
                tx,
                businessId,
                module.module_id,
                activated.module_revision,
              ),
            ).every(Boolean)
          )
            throw new WorkflowAuthorityDenied();
          graph = activated.definition;
        }
        const steps = (
          await tx.query<PublishedStep>(
            `SELECT step_key,parent_step_key,command_id,field_names FROM op.workflow_definition_steps
         WHERE business_id=$1 AND version_id=$2 ORDER BY step_key LIMIT 65`,
            [businessId, request.versionId],
          )
        ).rows;
        if (steps.length !== targets.size || (!graph && !targets.size))
          throw new WorkflowAuthorityDenied();
        const bindings = new Map<string, string>();
        if (graph) {
          const nodes = graph.nodes.filter((node) => node.kind === "command");
          for (const node of nodes) {
            if (node.binding === undefined) continue;
            const target = targets.get(node.key);
            if (
              !target ||
              (bindings.has(node.binding) &&
                bindings.get(node.binding) !== target)
            )
              throw new WorkflowAuthorityDenied();
            bindings.set(node.binding, target);
          }
          if (
            nodes.length !== steps.length ||
            nodes.some((node) => {
              const step = steps.find((value) => value.step_key === node.key);
              return (
                !step ||
                step.parent_step_key !== null ||
                step.command_id !== node.commandId ||
                node.fields.length !== step.field_names.length ||
                node.fields.some((field) => !step.field_names.includes(field))
              );
            })
          )
            throw new WorkflowAuthorityDenied();
        }
        const approved: {
          step: PublishedStep;
          target: string;
          basis: PolicyFacts;
          policyVersion: string | null;
          operation: WorkflowOperation;
        }[] = [];

        for (const step of steps) {
          const operation = this.operations.get(step.command_id);
          const target = targets.get(step.step_key);
          if (
            !operation?.requiresRecord ||
            !operation.allowedCallers.includes("workflow") ||
            !target
          )
            throw new WorkflowAuthorityDenied();
          // Capture the starting actor's permission, not an operator-call bypass at runtime.
          const forStart = { ...operation, allowedCallers: [principal.caller] };
          let basis: PolicyFacts = {};
          let policyVersion: string | null = null;
          for (const field of step.field_names.length
            ? step.field_names
            : [undefined]) {
            const decision = await this.resolver.evaluateScoped(
              tx,
              principal,
              businessId,
              forStart,
              { resourceId: target, ...(field === undefined ? {} : { field }) },
              operation.loadRecord,
              (facts) => {
                basis = facts;
              },
            );
            if (!decision.allowed) throw new WorkflowAuthorityDenied();
            policyVersion = decision.policyVersion;
          }
          approved.push({ step, target, basis, policyVersion, operation });
        }

        const runId = await allocatePlatformId(tx);
        await tx.query(
          `INSERT INTO op.workflow_runs (id,business_id,workflow_version_id,starting_user_id,start_key_digest,start_input_digest)
         VALUES ($1,$2,$3,$4,$5,$6)`,
          [
            runId,
            businessId,
            request.versionId,
            principal.userId,
            keyDigest,
            inputDigest,
          ],
        );
        for (const {
          step,
          target,
          basis,
          policyVersion,
          operation,
        } of approved) {
          await tx.query(
            `INSERT INTO op.workflow_run_steps
           (id,business_id,run_id,step_key,parent_step_key,command_id,resource_id,field_names,actor_basis,policy_version_id,permission,resource_kind)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8::text[],$9::jsonb,$10,$11,$12)`,
            [
              await allocatePlatformId(tx),
              businessId,
              runId,
              step.step_key,
              step.parent_step_key,
              step.command_id,
              target,
              step.field_names,
              JSON.stringify(basis),
              policyVersion,
              operation.permission,
              operation.resourceKind,
            ],
          );
        }
        if (graph)
          await startGraphProgress(
            tx,
            runId,
            graph,
            Object.fromEntries(bindings),
          );
        return { runId };
      },
    );
  }

  // Only a code-owned transactional handler belongs here. External dispatch uses a durable outbox.
  async continueStep(
    worker: BusinessAuthority,
    businessId: unknown,
    claim: { id: string; attempt: string },
    request: {
      stepKey: string;
      commandId: string;
      resourceId: string;
      fields: readonly string[];
      input?: object;
    },
    execute: (
      tx: BusinessTransaction,
      scope: {
        startingUserId: string;
        workflowVersionId: string;
        effectId: string;
        actorBasis: PolicyFacts;
      },
    ) => Promise<void | StepResult>,
    verify?: (
      tx: BusinessTransaction,
      scope: {
        runId: string;
        effectId: string;
        startingUserId: string;
        completed: boolean;
      },
    ) => Promise<void>,
  ): Promise<{ status: "completed" | "already-completed" }> {
    const access = BusinessAccess.authorize(worker, businessId, resumeRule);
    if (
      !isPlatformId(claim.id) ||
      typeof claim.attempt !== "string" ||
      !/^[1-9][0-9]{0,18}$/.test(claim.attempt) ||
      BigInt(claim.attempt) > 9_223_372_036_854_775_807n ||
      !isPlatformId(request.resourceId)
    )
      throw new WorkflowAuthorityDenied();
    return withBusinessTransaction(this.workerPool, access, async (tx) => {
      const args = [tx.businessId, claim.id, claim.attempt, tx.actorId];
      const current = (
        await tx.query<{ run_id: string }>(
          `SELECT run_id FROM op.workflow_jobs WHERE ${currentClaim} FOR UPDATE`,
          args,
        )
      ).rows[0];
      if (!current) throw new WorkflowAuthorityDenied();
      const snapshot = (
        await tx.query<StepSnapshot>(
          `SELECT step.*,run.starting_user_id,run.workflow_version_id,run.finished_at
         FROM op.workflow_run_steps AS step JOIN op.workflow_runs AS run
           ON run.business_id=step.business_id AND run.id=step.run_id
         WHERE step.business_id=$1 AND step.run_id=$2 AND step.step_key=$3
         FOR UPDATE OF step`,
          [tx.businessId, current.run_id, request.stepKey],
        )
      ).rows[0];
      if (
        !snapshot ||
        snapshot.command_id !== request.commandId ||
        snapshot.resource_id !== request.resourceId ||
        request.fields.some((field) => !snapshot.field_names.includes(field))
      )
        throw new WorkflowAuthorityDenied();
      const operation = this.operations.get(request.commandId);
      if (
        !operation?.allowedCallers.includes("workflow") ||
        operation.permission !== snapshot.permission ||
        operation.resourceKind !== snapshot.resource_kind
      )
        throw new WorkflowAuthorityDenied();
      if (
        !(await graphAllowsStep(
          tx,
          current.run_id,
          request.stepKey,
          claim.id,
          request.input,
        ))
      )
        throw new WorkflowAuthorityDenied();
      await verify?.(tx, {
        runId: current.run_id,
        effectId: snapshot.id,
        startingUserId: snapshot.starting_user_id,
        completed: snapshot.completed_at !== null,
      });
      if (snapshot.completed_at) return { status: "already-completed" };
      if (snapshot.finished_at) throw new WorkflowAuthorityDenied();
      if (snapshot.parent_step_key) {
        const parent = await tx.query(
          "SELECT id FROM op.workflow_run_steps WHERE business_id=$1 AND run_id=$2 AND step_key=$3 AND completed_at IS NOT NULL",
          [tx.businessId, current.run_id, snapshot.parent_step_key],
        );
        if (parent.rowCount !== 1) throw new WorkflowAuthorityDenied();
      }
      const live = await operation.loadRecord(
        tx,
        tx.businessId,
        request.resourceId,
      );
      if (
        !live ||
        live.businessId !== tx.businessId ||
        live.resourceId !== request.resourceId
      )
        throw new WorkflowAuthorityDenied();
      const outcome = await execute(tx, {
        startingUserId: snapshot.starting_user_id,
        workflowVersionId: snapshot.workflow_version_id,
        effectId: snapshot.id,
        actorBasis: snapshot.actor_basis,
      });
      const fenced = await tx.query(
        `UPDATE op.workflow_run_steps AS step SET completed_at=clock_timestamp()
         WHERE step.business_id=$1 AND step.id=$5 AND step.completed_at IS NULL
           AND EXISTS (SELECT 1 FROM op.workflow_jobs WHERE ${currentClaim})
           AND EXISTS (SELECT 1 FROM op.workflow_runs WHERE business_id=step.business_id AND id=step.run_id AND finished_at IS NULL)`,
        [...args, snapshot.id],
      );
      if (fenced.rowCount !== 1) throw new WorkflowAuthorityDenied();
      await checkpointGraphStep(
        tx,
        current.run_id,
        request.stepKey,
        outcome ?? "success",
        snapshot.id,
      );
      if (
        (
          await tx.query(
            `SELECT id FROM op.workflow_jobs WHERE ${currentClaim}`,
            args,
          )
        ).rowCount !== 1
      )
        throw new WorkflowAuthorityDenied();
      return { status: "completed" };
    });
  }
}

function hash(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}
