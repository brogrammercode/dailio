import {
  Controller,
  Get,
  Header,
  Headers,
  Inject,
  Module,
  Param,
  type DynamicModule,
} from "@nestjs/common";
import {
  attendancePersonFacts,
  resolveAttendancePolicy,
} from "../attendance/attendance-policy.js";
import { evaluateScopedBusinessOperation } from "../business/business-authority-resolver.js";
import { withVerifiedBusinessContext } from "../platform/business-transaction.js";
import { isPlatformId } from "../platform/platform-id.js";
import type { PostgresPool } from "../platform/postgres-transaction.js";
import { CommandFailure } from "../platform/protected-commands.js";
import {
  requireOperatorSession,
  type ProtectedCommandHttpOptions,
} from "./protected-command-http.js";

const token = Symbol("attendance-policies");
export interface AttendancePolicyOptions {
  pool: PostgresPool;
  sessions: ProtectedCommandHttpOptions["sessions"];
}

@Controller({
  path: "businesses/:businessId/attendance/people/:personId/policy",
  version: "1",
})
class AttendancePolicyController {
  constructor(
    @Inject(token) private readonly options: AttendancePolicyOptions,
  ) {}

  @Get()
  @Header("Cache-Control", "no-store")
  async read(
    @Param("businessId") businessId: string,
    @Param("personId") personId: string,
    @Headers("authorization") authorization: unknown,
  ) {
    const session = await requireOperatorSession(
      this.options.sessions,
      authorization,
    );
    if (![businessId, personId, session.userId].every(isPlatformId))
      throw new CommandFailure(403, "FORBIDDEN");
    const actor = {
      userId: session.userId,
      active: true,
      caller: "operator",
    } as const;
    return withVerifiedBusinessContext(
      this.options.pool,
      { businessId, actorId: actor.userId, caller: actor.caller },
      async (tx) => {
        const access = await evaluateScopedBusinessOperation(
          tx,
          actor,
          businessId,
          {
            permission: "attendance.policy.read",
            resourceKind: "attendance-person",
            requiresRecord: true,
            allowedCallers: ["operator"],
          },
          { resourceId: personId },
          attendancePersonFacts,
        );
        if (!access.allowed) throw new CommandFailure(403, "FORBIDDEN");
        return resolveAttendancePolicy(tx, personId);
      },
    );
  }
}

@Module({})
export class AttendancePolicyHttpModule {
  static register(options: AttendancePolicyOptions): DynamicModule {
    return {
      module: AttendancePolicyHttpModule,
      controllers: [AttendancePolicyController],
      providers: [{ provide: token, useValue: options }],
    };
  }
}
