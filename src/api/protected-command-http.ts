import {
  Body,
  Controller,
  Header,
  Headers,
  HttpCode,
  Inject,
  Module,
  Param,
  Post,
  UnauthorizedException,
  type DynamicModule,
} from "@nestjs/common";
import type { ApplicationSessions } from "../identity/application-sessions.js";
import type { ProtectedCommands } from "../platform/protected-commands.js";

const commandOptions = Symbol("protected-command-http");
export interface ProtectedCommandHttpOptions {
  readonly sessions: Pick<ApplicationSessions, "authenticate">;
  readonly commands: Pick<ProtectedCommands, "dispatch">;
}

@Controller({ path: "businesses/:businessId/commands", version: "1" })
class OperatorCommandController {
  constructor(
    @Inject(commandOptions)
    private readonly options: ProtectedCommandHttpOptions,
  ) {}

  @Post(":commandId")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async execute(
    @Headers("authorization") authorization: unknown,
    @Headers("idempotency-key") key: unknown,
    @Param("businessId") businessId: string,
    @Param("commandId") commandId: string,
    @Body() body: unknown,
  ) {
    const actor = await requireOperatorSession(
      this.options.sessions,
      authorization,
    );
    return this.options.commands.dispatch(
      { userId: actor.userId, active: true, caller: "operator" },
      businessId,
      commandId,
      key,
      body,
    );
  }
}

@Module({})
export class ProtectedCommandHttpModule {
  static register(options: ProtectedCommandHttpOptions): DynamicModule {
    return {
      module: ProtectedCommandHttpModule,
      controllers: [OperatorCommandController],
      providers: [{ provide: commandOptions, useValue: options }],
    };
  }
}

export async function requireOperatorSession(
  sessions: ProtectedCommandHttpOptions["sessions"],
  authorization: unknown,
) {
  const token =
    typeof authorization === "string"
      ? /^Bearer ([A-Za-z0-9_-]{43})$/i.exec(authorization)?.[1]
      : undefined;
  const actor = token && (await sessions.authenticate(token));
  if (!actor) throw new UnauthorizedException();
  return actor;
}
