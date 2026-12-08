import {
  checkHeldIntent,
  recordHeldExecution,
  saveHeldIntent,
  type ResolveHeldApproval,
} from "../workflow/held-intent.js";
import {
  BusinessAuthorityResolver,
  type AuthorizedRecordFacts,
  type BusinessOperation,
  type ReadOnlyQueries,
  type VerifiedBusinessPrincipal,
} from "../business/business-authority-resolver.js";
import {
  DirectoryAlreadyProcessed,
  DirectoryConflict,
  directoryDigest,
  recordBusinessCommand,
} from "../business/directory-command.js";
import type { WorkflowAuthority } from "../workflow/workflow-authority.js";
import {
  currentRepresentativeScopes,
  type RepresentativeScope,
} from "../business/representative-grants.js";
import type { BusinessAuthority } from "./business-access.js";
import {
  withVerifiedBusinessContext,
  type BusinessTransaction,
} from "./business-transaction.js";
import { isPlatformId } from "./platform-id.js";
import type { PostgresPool } from "./postgres-transaction.js";

type JsonValue =
  | null
  | boolean
  | number
  | string
  | readonly JsonValue[]
  | { readonly [name: string]: JsonValue };
export type CommandInput = { readonly [name: string]: JsonValue };

export class CommandFailure extends Error {
  constructor(
    readonly status: 400 | 403 | 409 | 412 | 422,
    readonly code: string,
  ) {
    super(code);
  }
}

interface VersionedRecordFacts extends AuthorizedRecordFacts {
  readonly version: number;
}

export interface ProtectedCommand extends BusinessOperation {
  readonly id: string;
  readonly lockMode?: "effect";
  readonly approval?: "required";
  readonly representativeScope?: RepresentativeScope;
  lockScope?(tx: BusinessTransaction, resourceId?: string): Promise<void>;
  parse(raw: unknown): CommandInput;
  authorizationFields?(input: CommandInput): readonly string[];
  loadRecord?: (
    sql: ReadOnlyQueries,
    businessId: string,
    resourceId: string,
  ) => Promise<VersionedRecordFacts | undefined>;
  execute(
    tx: BusinessTransaction,
    context: {
      readonly effectId: string;
      readonly resourceId?: string;
      readonly expectedVersion?: number;
      readonly actingUserId: string;
      readonly input: CommandInput;
    },
  ): Promise<object>;
}

interface CommandEnvelope {
  readonly resourceId?: string;
  readonly expectedVersion?: number;
  readonly input: CommandInput;
}

export class ProtectedCommands {
  private readonly commands: ReadonlyMap<string, ProtectedCommand>;
  constructor(
    private readonly pool: PostgresPool,
    commands: readonly ProtectedCommand[],
    private readonly resolver = new BusinessAuthorityResolver(pool),
  ) {
    const registered = new Map<string, ProtectedCommand>();
    for (const command of commands) {
      if (
        !/^[a-z][a-z0-9.-]{1,79}@[1-9][0-9]*$/.test(command.id) ||
        registered.has(command.id) ||
        command.requiresRecord !== Boolean(command.loadRecord)
      )
        throw new Error("Invalid protected command catalogue");
      registered.set(command.id, command);
    }
    this.commands = registered;
  }

  async dispatch(
    principal: VerifiedBusinessPrincipal,
    businessId: unknown,
    commandId: string,
    key: unknown,
    body: unknown,
  ): Promise<object> {
    if (
      principal.active !== true ||
      !isPlatformId(principal.userId) ||
      !isPlatformId(businessId) ||
      principal.caller === "workflow"
    ) {
      throw new CommandFailure(403, "FORBIDDEN");
    }
    const command = this.forCaller(commandId, principal.caller);
    if (command.approval) throw new CommandFailure(409, "APPROVAL_REQUIRED");
    if (typeof key !== "string" || !/^[A-Za-z0-9_-]{16,128}$/.test(key))
      throw new CommandFailure(400, "INVALID_REQUEST");
    const request = commandEnvelope(command, body);
    const fields = (
      command.authorizationFields?.(request.input) ?? Object.keys(request.input)
    )
      .slice()
      .sort();
    return withVerifiedBusinessContext(
      this.pool,
      { businessId, actorId: principal.userId, caller: principal.caller },
      async (tx) => {
        await tx.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [
          command.lockMode === "effect" && principal.caller !== "representative"
            ? JSON.stringify([
                "op:effect",
                businessId,
                principal.userId,
                command.id,
                directoryDigest(key),
              ])
            : "op:directory:" + businessId,
        ]);
        let record: VersionedRecordFacts | undefined;
        const read = command.loadRecord;
        const load =
          read === undefined
            ? undefined
            : async (sql: ReadOnlyQueries, scope: string, id: string) => {
                record ??= await read(sql, scope, id);
                return record;
              };
        if (principal.caller === "representative") {
          const grant = await currentRepresentativeScopes(tx);
          if (
            !command.representativeScope ||
            !grant?.scopes.includes(command.representativeScope)
          )
            throw new CommandFailure(403, "FORBIDDEN");
          const business = await tx.query(
            "SELECT 1 FROM op.businesses WHERE id=$1 AND status IN ('draft','active')",
            [businessId],
          );
          if (business.rowCount !== 1)
            throw new CommandFailure(403, "FORBIDDEN");
          if (request.resourceId) {
            record = await read?.(tx, businessId, request.resourceId);
            if (
              record?.businessId !== businessId ||
              record.resourceId !== request.resourceId
            )
              throw new CommandFailure(403, "FORBIDDEN");
          }
        } else
          for (const field of request.resourceId && fields.length
            ? fields
            : [undefined]) {
            const decision = await this.resolver.evaluateScoped(
              tx,
              principal,
              businessId,
              command,
              {
                ...(request.resourceId
                  ? { resourceId: request.resourceId }
                  : {}),
                ...(field === undefined ? {} : { field }),
              },
              load,
            );
            if (!decision.allowed) throw new CommandFailure(403, "FORBIDDEN");
          }

        await command.lockScope?.(tx, request.resourceId);
        try {
          return await recordBusinessCommand(
            tx,
            command.id,
            directoryDigest(key),
            directoryDigest(
              canonical({
                input: request.input,
                resourceId: request.resourceId ?? null,
                expectedVersion: request.expectedVersion ?? null,
              }),
            ),
            async (effectId) => {
              if (
                request.resourceId &&
                record?.version !== request.expectedVersion
              )
                throw new CommandFailure(412, "VERSION_CONFLICT");
              return command.execute(tx, {
                ...request,
                effectId,
                actingUserId: principal.userId,
              });
            },
          );
        } catch (error) {
          if (error instanceof DirectoryConflict)
            throw new CommandFailure(409, "IDEMPOTENCY_CONFLICT");
          if (error instanceof DirectoryAlreadyProcessed)
            throw new CommandFailure(409, "ALREADY_PROCESSED");
          throw error;
        }
      },
    );
  }

  async holdForWorkflow(
    principal: VerifiedBusinessPrincipal,
    businessId: unknown,
    runId: unknown,
    key: unknown,
    body: unknown,
    resolve: ResolveHeldApproval,
  ) {
    if (
      principal.active !== true ||
      principal.caller !== "operator" ||
      !isPlatformId(principal.userId) ||
      !isPlatformId(businessId) ||
      !isPlatformId(runId)
    )
      throw new CommandFailure(403, "FORBIDDEN");
    if (typeof key !== "string" || !/^[A-Za-z0-9_-]{16,128}$/.test(key))
      throw new CommandFailure(400, "INVALID_REQUEST");
    const { commandId, stepKey, ...envelope } = objectInput(body);
    if (
      typeof commandId !== "string" ||
      typeof stepKey !== "string" ||
      !/^[a-z][a-z0-9_-]{0,63}$/.test(stepKey)
    )
      throw new CommandFailure(422, "VALIDATION_FAILED");
    const command = this.forCaller(commandId, "operator");
    const request = commandEnvelope(command, envelope);
    const { resourceId, expectedVersion, input } = request;
    const read = command.loadRecord;
    if (
      command.approval !== "required" ||
      !command.allowedCallers.includes("workflow") ||
      !read ||
      !resourceId ||
      expectedVersion === undefined
    )
      throw new CommandFailure(403, "FORBIDDEN");
    const fields = [
      ...(command.authorizationFields?.(input) ?? Object.keys(input)),
    ].sort();
    const binding = {
      runId,
      stepKey,
      commandId,
      resourceId,
      expectedVersion,
      input,
      fields,
    };
    const digest = heldDigest(commandId, request);
    return withVerifiedBusinessContext(
      this.pool,
      { businessId, actorId: principal.userId, caller: "operator" },
      async (tx) => {
        await tx.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [
          "op:directory:" + businessId,
        ]);
        const record = await read(tx, businessId, resourceId);
        for (const field of fields.length ? fields : [undefined]) {
          const allowed = await this.resolver.evaluateScoped(
            tx,
            principal,
            businessId,
            command,
            { resourceId, ...(field === undefined ? {} : { field }) },
            async () => record,
          );
          if (!allowed.allowed) throw new CommandFailure(403, "FORBIDDEN");
        }
        try {
          return await recordBusinessCommand(
            tx,
            "workflow.intent.hold@1",
            directoryDigest(key),
            directoryDigest(canonical(binding)),
            async (effectId) => {
              if (record?.version !== expectedVersion)
                throw new CommandFailure(412, "VERSION_CONFLICT");
              return saveHeldIntent(tx, binding, effectId, digest, resolve);
            },
          );
        } catch (error) {
          if (error instanceof DirectoryConflict)
            throw new CommandFailure(409, "IDEMPOTENCY_CONFLICT");
          if (error instanceof DirectoryAlreadyProcessed)
            throw new CommandFailure(409, "ALREADY_PROCESSED");
          throw error;
        }
      },
    );
  }

  async dispatchWorkflow(
    authority: WorkflowAuthority,
    worker: BusinessAuthority,
    businessId: unknown,
    claim: { id: string; attempt: string },
    stepKey: string,
    commandId: string,
    body: unknown,
    heldIntentId?: string,
  ) {
    const command = this.forCaller(commandId, "workflow");
    if (command.approval && !isPlatformId(heldIntentId))
      throw new CommandFailure(409, "APPROVAL_REQUIRED");
    if (!command.approval && heldIntentId !== undefined)
      throw new CommandFailure(403, "FORBIDDEN");
    const request = commandEnvelope(command, body);
    if (!request.resourceId || !command.loadRecord)
      throw new CommandFailure(403, "FORBIDDEN");
    const resourceId = request.resourceId;
    const read = command.loadRecord;
    return authority.continueStep(
      worker,
      businessId,
      claim,
      {
        stepKey,
        commandId,
        resourceId,
        input: request.input,
        fields:
          command.authorizationFields?.(request.input) ??
          Object.keys(request.input),
      },
      async (tx, scope) => {
        await command.lockScope?.(tx, resourceId);
        const record = await read(tx, tx.businessId, resourceId);
        if (
          record?.businessId !== tx.businessId ||
          record.resourceId !== resourceId
        )
          throw new CommandFailure(403, "FORBIDDEN");
        if (record.version !== request.expectedVersion)
          throw new CommandFailure(412, "VERSION_CONFLICT");
        await command.execute(tx, {
          ...request,
          effectId: scope.effectId,
          actingUserId: scope.startingUserId,
        });
        if (heldIntentId)
          await recordHeldExecution(tx, heldIntentId, scope.effectId);
      },
      heldIntentId
        ? (tx, scope) =>
            checkHeldIntent(
              tx,
              heldIntentId,
              scope,
              heldDigest(commandId, request),
            )
        : undefined,
    );
  }

  private forCaller(
    id: string,
    caller: BusinessOperation["allowedCallers"][number],
  ): ProtectedCommand {
    const command = this.commands.get(id);
    if (!command?.allowedCallers.includes(caller))
      throw new CommandFailure(403, "FORBIDDEN");
    return command;
  }
}

function commandEnvelope(
  command: ProtectedCommand,
  body: unknown,
): CommandEnvelope {
  const value = objectInput(body);
  if (
    Object.keys(value).some(
      (key) =>
        key !== "resourceId" && key !== "expectedVersion" && key !== "input",
    )
  ) {
    throw new CommandFailure(400, "INVALID_REQUEST");
  }
  const input = command.parse(value.input);
  if (!command.requiresRecord) {
    if (
      Object.hasOwn(value, "resourceId") ||
      Object.hasOwn(value, "expectedVersion")
    )
      throw new CommandFailure(400, "INVALID_REQUEST");
    return { input };
  }
  if (
    !isPlatformId(value.resourceId) ||
    typeof value.expectedVersion !== "number" ||
    !Number.isSafeInteger(value.expectedVersion) ||
    value.expectedVersion < 1
  )
    throw new CommandFailure(422, "VALIDATION_FAILED");
  return {
    input,
    resourceId: value.resourceId,
    expectedVersion: value.expectedVersion,
  };
}

export function objectInput(input: unknown): Record<string, unknown> {
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw new CommandFailure(422, "VALIDATION_FAILED");
  return input as Record<string, unknown>;
}

function canonical(value: JsonValue): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  const record = value as CommandInput;
  return (
    "{" +
    Object.keys(record)
      .sort()
      .map((key) => JSON.stringify(key) + ":" + canonical(record[key]!))
      .join(",") +
    "}"
  );
}

function heldDigest(commandId: string, request: CommandEnvelope) {
  return directoryDigest(
    canonical({
      commandId,
      input: request.input,
      resourceId: request.resourceId ?? null,
      expectedVersion: request.expectedVersion ?? null,
    }),
  );
}
