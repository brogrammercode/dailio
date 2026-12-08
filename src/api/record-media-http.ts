import {
  Controller,
  Get,
  Header,
  Headers,
  HttpCode,
  Inject,
  Module,
  Param,
  Put,
  Req,
  Res,
  type DynamicModule,
} from "@nestjs/common";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { RecordMedia } from "../media/record-media.js";
import { privateUpload } from "./private-upload.js";
import {
  requireOperatorSession,
  type ProtectedCommandHttpOptions,
} from "./protected-command-http.js";

const token = Symbol("record-media");

export interface RecordMediaOptions {
  sessions: ProtectedCommandHttpOptions["sessions"];
  media: RecordMedia;
}

@Controller({
  path: "businesses/:businessId/records/:recordId/attachments",
  version: "1",
})
class RecordMediaController {
  constructor(@Inject(token) private readonly options: RecordMediaOptions) {}

  @Get()
  @Header("Cache-Control", "no-store")
  async status(
    @Headers("authorization") authorization: unknown,
    @Param("businessId") businessId: string,
    @Param("recordId") recordId: string,
  ) {
    const actor = await requireOperatorSession(
      this.options.sessions,
      authorization,
    );
    return this.options.media.list(actor.userId, businessId, recordId);
  }

  @Put(":id")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async upload(
    @Headers("authorization") authorization: unknown,
    @Param("businessId") businessId: string,
    @Param("recordId") recordId: string,
    @Param("id") id: string,
    @Req() request: IncomingMessage,
  ) {
    const actor = await requireOperatorSession(
      this.options.sessions,
      authorization,
    );
    const source = privateUpload(request);
    return this.options.media.upload(
      actor.userId,
      businessId,
      recordId,
      id,
      source.length,
      source.read,
    );
  }

  @Get(":id/content")
  async download(
    @Headers("authorization") authorization: unknown,
    @Param("businessId") businessId: string,
    @Param("recordId") recordId: string,
    @Param("id") id: string,
    @Res() response: ServerResponse,
  ) {
    const actor = await requireOperatorSession(
      this.options.sessions,
      authorization,
    );
    const asset = await this.options.media.download(
      actor.userId,
      businessId,
      recordId,
      id,
    );
    response.statusCode = 200;
    response.setHeader("Content-Type", asset.mime);
    response.setHeader("Content-Length", asset.content.length);
    response.setHeader("Content-Disposition", "attachment");
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("Cache-Control", "private, no-store");
    response.end(asset.content);
  }
}

@Module({})
export class RecordMediaHttpModule {
  static register(options: RecordMediaOptions): DynamicModule {
    return {
      module: RecordMediaHttpModule,
      controllers: [RecordMediaController],
      providers: [{ provide: token, useValue: options }],
    };
  }
}
