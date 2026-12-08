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
  Put,
  Req,
  type DynamicModule,
} from "@nestjs/common";
import type { IncomingMessage } from "node:http";
import type { AttendanceEvidence } from "../attendance/evidence.js";
import { privateUpload } from "./private-upload.js";
import {
  requireOperatorSession,
  type ProtectedCommandHttpOptions,
} from "./protected-command-http.js";

const token = Symbol("attendance-evidence");
export interface AttendanceEvidenceOptions {
  sessions: ProtectedCommandHttpOptions["sessions"];
  evidence: AttendanceEvidence;
}

@Controller({
  path: "businesses/:businessId/attendance/people/:personId/evidence",
  version: "1",
})
class AttendanceEvidenceController {
  constructor(
    @Inject(token) private readonly options: AttendanceEvidenceOptions,
  ) {}

  @Post()
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async capture(
    @Param("businessId") businessId: string,
    @Param("personId") personId: string,
    @Headers("authorization") authorization: unknown,
    @Headers("idempotency-key") key: unknown,
    @Body() body: unknown,
  ) {
    const actor = await requireOperatorSession(
      this.options.sessions,
      authorization,
    );
    return this.options.evidence.capture(
      actor.userId,
      businessId,
      personId,
      key,
      body,
    );
  }

  @Get(":id")
  @Header("Cache-Control", "no-store")
  async status(
    @Param("businessId") businessId: string,
    @Param("personId") personId: string,
    @Param("id") id: string,
    @Headers("authorization") authorization: unknown,
  ) {
    const actor = await requireOperatorSession(
      this.options.sessions,
      authorization,
    );
    return this.options.evidence.status(actor.userId, businessId, personId, id);
  }

  @Put(":id/selfie")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async selfie(
    @Param("businessId") businessId: string,
    @Param("personId") personId: string,
    @Param("id") id: string,
    @Headers("authorization") authorization: unknown,
    @Req() request: IncomingMessage,
  ) {
    const actor = await requireOperatorSession(
      this.options.sessions,
      authorization,
    );
    const source = privateUpload(request);
    return this.options.evidence.upload(
      actor.userId,
      businessId,
      personId,
      id,
      source.length,
      source.read,
    );
  }
}

@Module({})
export class AttendanceEvidenceHttpModule {
  static register(options: AttendanceEvidenceOptions): DynamicModule {
    return {
      module: AttendanceEvidenceHttpModule,
      controllers: [AttendanceEvidenceController],
      providers: [{ provide: token, useValue: options }],
    };
  }
}
