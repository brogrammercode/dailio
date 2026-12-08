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
import type { AttendanceSessions } from "../attendance/sessions.js";
import {
  requireOperatorSession,
  type ProtectedCommandHttpOptions,
} from "./protected-command-http.js";

const token = Symbol("attendance-sessions");
export interface AttendanceSessionsOptions {
  sessions: ProtectedCommandHttpOptions["sessions"];
  attendance: AttendanceSessions;
}

@Controller({
  path: "businesses/:businessId/attendance/people/:personId",
  version: "1",
})
class AttendanceSessionsController {
  constructor(
    @Inject(token) private readonly options: AttendanceSessionsOptions,
  ) {}

  @Get("session")
  @Header("Cache-Control", "no-store")
  async current(
    @Param("businessId") businessId: string,
    @Param("personId") personId: string,
    @Headers("authorization") authorization: unknown,
  ) {
    const actor = await requireOperatorSession(
      this.options.sessions,
      authorization,
    );
    return this.options.attendance.current(actor.userId, businessId, personId);
  }

  @Post("punches")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async punch(
    @Param("businessId") businessId: string,
    @Param("personId") personId: string,
    @Headers("authorization") authorization: unknown,
    @Headers("idempotency-key") key: unknown,
    @Body() input: unknown,
  ) {
    const actor = await requireOperatorSession(
      this.options.sessions,
      authorization,
    );
    return this.options.attendance.punch(
      actor.userId,
      businessId,
      personId,
      key,
      input,
    );
  }

  @Post("corrections")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async correct(
    @Param("businessId") businessId: string,
    @Param("personId") personId: string,
    @Headers("authorization") authorization: unknown,
    @Headers("idempotency-key") key: unknown,
    @Body() input: unknown,
  ) {
    const actor = await requireOperatorSession(
      this.options.sessions,
      authorization,
    );
    return this.options.attendance.correct(
      actor.userId,
      businessId,
      personId,
      key,
      input,
    );
  }
}

@Module({})
export class AttendanceSessionsHttpModule {
  static register(options: AttendanceSessionsOptions): DynamicModule {
    return {
      module: AttendanceSessionsHttpModule,
      controllers: [AttendanceSessionsController],
      providers: [{ provide: token, useValue: options }],
    };
  }
}
