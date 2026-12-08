import { readConfigurationDiff } from "../configuration/configuration-diff.js";
import { queryRecords } from "../configuration/record-queries.js";
import { readRecordCalculation } from "../configuration/record-calculation.js";
import {
  Body,
  Controller,
  Get,
  Header,
  Headers,
  Inject,
  Module,
  Param,
  Post,
  HttpCode,
  Query,
  type DynamicModule,
} from "@nestjs/common";
import { readIncomingLinks } from "../configuration/record-relationships.js";
import { withVerifiedBusinessContext } from "../platform/business-transaction.js";
import { isPlatformId } from "../platform/platform-id.js";
import type { PostgresPool } from "../platform/postgres-transaction.js";
import { CommandFailure } from "../platform/protected-commands.js";
import {
  requireOperatorSession,
  type ProtectedCommandHttpOptions,
} from "./protected-command-http.js";

export interface RecordRelationsHttpOptions {
  readonly pool: PostgresPool;
  readonly cursorKey: Buffer;
  readonly sessions: ProtectedCommandHttpOptions["sessions"];
}

const optionsToken = Symbol("record-relations-http");

@Controller({
  path: "businesses/:businessId/custom-records/:recordId",
  version: "1",
})
class RecordRelationsController {
  constructor(
    @Inject(optionsToken) private readonly options: RecordRelationsHttpOptions,
  ) {}

  @Get("incoming-relationships")
  @Header("Cache-Control", "no-store")
  async list(
    @Param("businessId") businessId: string,
    @Param("recordId") recordId: string,
    @Query("after") after: unknown,
    @Headers("authorization") authorization: unknown,
  ) {
    const actor = await requireOperatorSession(
      this.options.sessions,
      authorization,
    );
    if (
      !isPlatformId(businessId) ||
      !isPlatformId(recordId) ||
      (after !== undefined && !isPlatformId(after))
    )
      throw new CommandFailure(422, "VALIDATION_FAILED");
    return withVerifiedBusinessContext(
      this.options.pool,
      { businessId, actorId: actor.userId, caller: "operator" },
      (tx) => readIncomingLinks(tx, recordId, after),
    );
  }

  @Get("calculations/:fieldId")
  @Header("Cache-Control", "no-store")
  async calculation(
    @Param("businessId") businessId: string,
    @Param("recordId") recordId: string,
    @Param("fieldId") fieldId: string,
    @Headers("authorization") authorization: unknown,
  ) {
    const actor = await requireOperatorSession(
      this.options.sessions,
      authorization,
    );
    if (
      !isPlatformId(businessId) ||
      !isPlatformId(recordId) ||
      !isPlatformId(fieldId)
    )
      throw new CommandFailure(422, "VALIDATION_FAILED");
    return withVerifiedBusinessContext(
      this.options.pool,
      { businessId, actorId: actor.userId, caller: "operator" },
      (tx) => readRecordCalculation(tx, recordId, fieldId),
    );
  }
}

@Controller({
  path: "businesses/:businessId/custom-record-types/:typeId/records",
  version: "1",
})
class RecordQueryController {
  constructor(
    @Inject(optionsToken) private readonly options: RecordRelationsHttpOptions,
  ) {}

  @Post("query")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async query(
    @Param("businessId") businessId: string,
    @Param("typeId") typeId: string,
    @Headers("authorization") authorization: unknown,
    @Body() body: unknown,
  ) {
    const actor = await requireOperatorSession(
      this.options.sessions,
      authorization,
    );
    if (!isPlatformId(businessId) || !isPlatformId(typeId))
      throw new CommandFailure(422, "VALIDATION_FAILED");
    return withVerifiedBusinessContext(
      this.options.pool,
      { businessId, actorId: actor.userId, caller: "operator" },
      (tx) => queryRecords(tx, typeId, body, this.options.cursorKey),
    );
  }
}

@Controller({
  path: "businesses/:businessId/configuration/modules/:moduleId",
  version: "1",
})
class ConfigurationQueryController {
  constructor(
    @Inject(optionsToken) private readonly options: RecordRelationsHttpOptions,
  ) {}

  @Get("diff")
  @Header("Cache-Control", "no-store")
  async diff(
    @Param("businessId") businessId: string,
    @Param("moduleId") moduleId: string,
    @Query("field") field: unknown,
    @Headers("authorization") authorization: unknown,
  ) {
    const actor = await requireOperatorSession(
      this.options.sessions,
      authorization,
    );
    if (
      !isPlatformId(businessId) ||
      !isPlatformId(moduleId) ||
      (field !== undefined && !isPlatformId(field))
    )
      throw new CommandFailure(422, "VALIDATION_FAILED");
    return withVerifiedBusinessContext(
      this.options.pool,
      { businessId, actorId: actor.userId, caller: "operator" },
      (tx) => readConfigurationDiff(tx, moduleId, field),
    );
  }
}

@Module({})
export class RecordRelationsHttpModule {
  static register(options: RecordRelationsHttpOptions): DynamicModule {
    if (options.cursorKey.length !== 32)
      throw new Error("Invalid record query cursor key");
    return {
      module: RecordRelationsHttpModule,
      controllers: [
        RecordRelationsController,
        RecordQueryController,
        ConfigurationQueryController,
      ],
      providers: [{ provide: optionsToken, useValue: options }],
    };
  }
}
