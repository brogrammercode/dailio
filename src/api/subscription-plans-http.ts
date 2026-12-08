import {
  Controller,
  Get,
  Header,
  Headers,
  Inject,
  Module,
  Param,
  Query,
  type DynamicModule,
} from "@nestjs/common";
import {
  evaluateScopedBusinessOperation,
  type BusinessOperation,
  type ReadOnlyQueries,
  type AuthorizedRecordFacts,
} from "../business/business-authority-resolver.js";
import {
  withVerifiedBusinessContext,
  type BusinessTransaction,
} from "../platform/business-transaction.js";
import { isPlatformId } from "../platform/platform-id.js";
import type { PostgresPool } from "../platform/postgres-transaction.js";
import { CommandFailure } from "../platform/protected-commands.js";
import {
  planFacts,
  readSubscriptionPlan,
  readSubscription,
  subscriptionFacts,
} from "../subscriptions/plans.js";
import {
  requireOperatorSession,
  type ProtectedCommandHttpOptions,
} from "./protected-command-http.js";

const token = Symbol("subscription-reads");
export interface SubscriptionReadOptions {
  pool: PostgresPool;
  sessions: ProtectedCommandHttpOptions["sessions"];
}
const operator = ["operator"] as const;

@Controller({ path: "businesses/:businessId/subscriptions", version: "1" })
class SubscriptionReadController {
  constructor(
    @Inject(token) private readonly options: SubscriptionReadOptions,
  ) {}

  private async scoped<T>(
    authorization: unknown,
    businessId: string,
    id: string,
    operation: BusinessOperation,
    facts: (
      sql: ReadOnlyQueries,
      businessId: string,
      id: string,
    ) => Promise<AuthorizedRecordFacts | undefined>,
    read: (tx: BusinessTransaction) => Promise<T>,
  ) {
    const session = await requireOperatorSession(
      this.options.sessions,
      authorization,
    );
    if (![businessId, id, session.userId].every(isPlatformId))
      throw new CommandFailure(403, "FORBIDDEN");
    const actor = {
      userId: session.userId,
      caller: "operator",
      active: true,
    } as const;
    return withVerifiedBusinessContext(
      this.options.pool,
      { businessId, actorId: actor.userId, caller: actor.caller },
      async (tx) => {
        const access = await evaluateScopedBusinessOperation(
          tx,
          actor,
          businessId,
          operation,
          { resourceId: id },
          facts,
        );
        if (!access.allowed) throw new CommandFailure(403, "FORBIDDEN");
        return read(tx);
      },
    );
  }

  @Get("plans/:id")
  @Header("Cache-Control", "no-store")
  plan(
    @Headers("authorization") authorization: unknown,
    @Param("businessId") businessId: string,
    @Param("id") id: string,
    @Query("revision") revision: unknown,
  ) {
    if (
      revision !== undefined &&
      (typeof revision !== "string" ||
        !/^[1-9][0-9]{0,9}$/.test(revision) ||
        Number(revision) > 2_147_483_647)
    )
      throw new CommandFailure(422, "VALIDATION_FAILED");
    return this.scoped(
      authorization,
      businessId,
      id,
      {
        permission: "subscription.plan.read",
        resourceKind: "subscription-plan",
        requiresRecord: true,
        allowedCallers: operator,
      },
      planFacts,
      (tx) =>
        readSubscriptionPlan(
          tx,
          id,
          revision === undefined ? undefined : Number(revision),
        ),
    );
  }

  @Get(":id")
  @Header("Cache-Control", "no-store")
  subscription(
    @Headers("authorization") authorization: unknown,
    @Param("businessId") businessId: string,
    @Param("id") id: string,
  ) {
    return this.scoped(
      authorization,
      businessId,
      id,
      {
        permission: "subscription.read",
        resourceKind: "subscription",
        requiresRecord: true,
        allowedCallers: operator,
      },
      subscriptionFacts,
      (tx) => readSubscription(tx, id),
    );
  }
}

@Module({})
export class SubscriptionReadHttpModule {
  static register(options: SubscriptionReadOptions): DynamicModule {
    return {
      module: SubscriptionReadHttpModule,
      controllers: [SubscriptionReadController],
      providers: [{ provide: token, useValue: options }],
    };
  }
}
