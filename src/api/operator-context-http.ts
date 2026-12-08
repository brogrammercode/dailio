import {
  readDraftForm,
  readWorkspace,
} from "../configuration/operator-workspace.js";
import type { BusinessTransaction } from "../platform/business-transaction.js";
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
import { evaluateScopedBusinessOperation } from "../business/business-authority-resolver.js";
import { withVerifiedBusinessContext } from "../platform/business-transaction.js";
import { isPlatformId } from "../platform/platform-id.js";
import { CommandFailure } from "../platform/protected-commands.js";
import {
  withPostgresTransaction,
  type PostgresPool,
} from "../platform/postgres-transaction.js";
import {
  requireOperatorSession,
  type ProtectedCommandHttpOptions,
} from "./protected-command-http.js";

const optionsToken = Symbol("operator-context-http");
export interface OperatorContextHttpOptions {
  readonly sessions: ProtectedCommandHttpOptions["sessions"];
  readonly discoveryPool: PostgresPool;
  readonly businessPool: PostgresPool;
}

@Controller({ path: "operator/businesses", version: "1" })
class OperatorContextController {
  constructor(
    @Inject(optionsToken) private readonly options: OperatorContextHttpOptions,
  ) {}

  @Get()
  @Header("Cache-Control", "no-store")
  async list(
    @Headers("authorization") token: unknown,
    @Query("after") after: unknown,
  ) {
    const actor = await requireOperatorSession(this.options.sessions, token);
    if (after !== undefined && !isPlatformId(after))
      throw new CommandFailure(422, "VALIDATION_FAILED");
    return withPostgresTransaction(this.options.discoveryPool, async (tx) => {
      await tx.query("SELECT set_config('dailio.actor_id',$1,true)", [
        actor.userId,
      ]);
      const listed = (
        await tx.query<{ id: string; name: string }>(
          `SELECT id,name FROM op.businesses WHERE status='active' AND ($2::text IS NULL OR id>$2)
         AND (EXISTS (SELECT 1 FROM op.business_owners WHERE business_id=businesses.id AND user_id=$1 AND revoked_at IS NULL)
          OR EXISTS (SELECT 1 FROM op.business_people AS person JOIN op.person_capacities AS capacity
               ON capacity.business_id=person.business_id AND capacity.entity_id=person.id
             WHERE person.business_id=businesses.id AND person.user_id=$1 AND person.archived_at IS NULL AND person.blocked_at IS NULL
               AND capacity.capacity='staff' AND capacity.active))
         AND NOT EXISTS (SELECT 1 FROM op.business_people WHERE business_id=businesses.id AND user_id=$1 AND blocked_at IS NOT NULL)
         ORDER BY id LIMIT 31`,
          [actor.userId, after ?? null],
        )
      ).rows;
      return {
        items: listed.slice(0, 30),
        next: listed.length > 30 ? listed[29]!.id : null,
      };
    });
  }

  @Get(":businessId/context")
  @Header("Cache-Control", "no-store")
  async context(
    @Headers("authorization") token: unknown,
    @Param("businessId") businessId: string,
  ) {
    const session = await requireOperatorSession(this.options.sessions, token);
    if (!isPlatformId(businessId))
      throw new CommandFailure(422, "VALIDATION_FAILED");
    const actor = {
      userId: session.userId,
      caller: "operator" as const,
      active: true,
    };
    return withVerifiedBusinessContext(
      this.options.businessPool,
      { businessId, actorId: actor.userId, caller: actor.caller },
      async (tx) => {
        const active = await requireActiveBusiness(tx);
        const builder = await evaluateScopedBusinessOperation(
          tx,
          actor,
          businessId,
          {
            permission: "configuration.modules.create",
            resourceKind: "module",
            requiresRecord: false,
            allowedCallers: ["operator"],
          },
        );
        return {
          id: businessId,
          name: active.name,
          navigation: builder.allowed
            ? ["workspace", "builder"]
            : ["workspace"],
        };
      },
    );
  }

  @Get(":businessId/workspace")
  @Header("Cache-Control", "no-store")
  async workspace(
    @Headers("authorization") token: unknown,
    @Param("businessId") businessId: string,
  ) {
    const actor = await requireOperatorSession(this.options.sessions, token);
    if (!isPlatformId(businessId))
      throw new CommandFailure(422, "VALIDATION_FAILED");
    return withVerifiedBusinessContext(
      this.options.businessPool,
      { businessId, actorId: actor.userId, caller: "operator" },
      async (tx) => {
        await requireActiveBusiness(tx);
        return readWorkspace(tx);
      },
    );
  }

  @Get(":businessId/workspace/record-types/:typeId")
  @Header("Cache-Control", "no-store")
  async draft(
    @Headers("authorization") token: unknown,
    @Param("businessId") businessId: string,
    @Param("typeId") typeId: string,
    @Query("draft") draft: unknown,
  ) {
    const actor = await requireOperatorSession(this.options.sessions, token);
    if (
      !isPlatformId(businessId) ||
      !isPlatformId(typeId) ||
      (draft !== undefined && !isPlatformId(draft))
    )
      throw new CommandFailure(422, "VALIDATION_FAILED");
    return withVerifiedBusinessContext(
      this.options.businessPool,
      { businessId, actorId: actor.userId, caller: "operator" },
      async (tx) => {
        await requireActiveBusiness(tx);
        return readDraftForm(tx, typeId, draft);
      },
    );
  }
}

async function requireActiveBusiness(tx: BusinessTransaction) {
  const active = (
    await tx.query<{ name: string }>(
      `SELECT name FROM op.businesses WHERE id=$1 AND status='active'
          AND (EXISTS (SELECT 1 FROM op.business_owners WHERE business_id=$1 AND user_id=$2 AND revoked_at IS NULL)
           OR EXISTS (SELECT 1 FROM op.business_people AS person JOIN op.person_capacities AS capacity
             ON capacity.business_id=person.business_id AND capacity.entity_id=person.id
             WHERE person.business_id=$1 AND person.user_id=$2 AND person.archived_at IS NULL AND person.blocked_at IS NULL
               AND capacity.capacity='staff' AND capacity.active))
          AND NOT EXISTS (SELECT 1 FROM op.business_people WHERE business_id=$1 AND user_id=$2 AND blocked_at IS NOT NULL)`,
      [tx.businessId, tx.actorId],
    )
  ).rows[0];
  if (!active) throw new CommandFailure(403, "FORBIDDEN");
  return active;
}

@Module({})
export class OperatorContextHttpModule {
  static register(options: OperatorContextHttpOptions): DynamicModule {
    return {
      module: OperatorContextHttpModule,
      controllers: [OperatorContextController],
      providers: [{ provide: optionsToken, useValue: options }],
    };
  }
}
