import {
  Body,
  Controller,
  Get,
  Header,
  Headers,
  HttpCode,
  Inject,
  Module,
  Param,
  Post,
  type DynamicModule,
} from "@nestjs/common";
import type { ResolveHeldApproval } from "../workflow/held-intent.js";
import { readRunTimeline } from "../workflow/run-recovery.js";
import { withVerifiedBusinessContext } from "../platform/business-transaction.js";
import { isPlatformId } from "../platform/platform-id.js";
import {
  CommandFailure,
  type ProtectedCommands,
} from "../platform/protected-commands.js";
import type { PostgresPool } from "../platform/postgres-transaction.js";
import {
  requireOperatorSession,
  type ProtectedCommandHttpOptions,
} from "./protected-command-http.js";

const optionsToken = Symbol("workflow-operations-http");
export interface WorkflowOperationsOptions {
  pool: PostgresPool;
  sessions: ProtectedCommandHttpOptions["sessions"];
  commands: Pick<ProtectedCommands, "holdForWorkflow">;
  resolveApproval: ResolveHeldApproval;
}

@Controller({
  path: "businesses/:businessId/workflow-runs/:runId",
  version: "1",
})
class WorkflowOperationsController {
  constructor(
    @Inject(optionsToken) private readonly options: WorkflowOperationsOptions,
  ) {}

  @Get()
  @Header("Cache-Control", "no-store")
  async timeline(
    @Param("businessId") businessId: string,
    @Param("runId") runId: string,
    @Headers("authorization") token: unknown,
  ) {
    const actor = await requireOperatorSession(this.options.sessions, token);
    if (!isPlatformId(businessId) || !isPlatformId(runId))
      throw new CommandFailure(422, "VALIDATION_FAILED");
    return withVerifiedBusinessContext(
      this.options.pool,
      { businessId, actorId: actor.userId, caller: "operator" },
      (tx) => readRunTimeline(tx, runId),
    );
  }

  @Post("intents")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async hold(
    @Param("businessId") businessId: string,
    @Param("runId") runId: string,
    @Headers("authorization") token: unknown,
    @Headers("idempotency-key") key: unknown,
    @Body() body: unknown,
  ) {
    const actor = await requireOperatorSession(this.options.sessions, token);
    return this.options.commands.holdForWorkflow(
      { userId: actor.userId, active: true, caller: "operator" },
      businessId,
      runId,
      key,
      body,
      this.options.resolveApproval,
    );
  }
}

@Module({})
export class WorkflowOperationsHttpModule {
  static register(options: WorkflowOperationsOptions): DynamicModule {
    return {
      module: WorkflowOperationsHttpModule,
      controllers: [WorkflowOperationsController],
      providers: [{ provide: optionsToken, useValue: options }],
    };
  }
}
