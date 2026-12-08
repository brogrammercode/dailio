import { randomUUID } from "node:crypto";
import {
  Catch,
  HttpException,
  type ArgumentsHost,
  type ExceptionFilter,
} from "@nestjs/common";
import { HttpAdapterHost } from "@nestjs/core";
import type { ServerResponse } from "node:http";

import { CommandFailure } from "../platform/protected-commands.js";

const codes: Readonly<Record<number, string>> = {
  400: "INVALID_REQUEST",
  401: "AUTHENTICATION_REQUIRED",
  403: "FORBIDDEN",
  404: "NOT_FOUND",
  409: "CONFLICT",
  412: "VERSION_CONFLICT",
  413: "PAYLOAD_TOO_LARGE",
  414: "REQUEST_TARGET_TOO_LONG",
  422: "VALIDATION_FAILED",
  429: "RATE_LIMITED",
  500: "INTERNAL_ERROR",
  503: "DEPENDENCY_UNAVAILABLE",
};

@Catch()
export class HttpErrorFilter implements ExceptionFilter {
  constructor(private readonly adapters: HttpAdapterHost) {}

  catch(error: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<ServerResponse>();
    if (response.headersSent) {
      this.adapters.httpAdapter.end(response);
      return;
    }

    const status =
      error instanceof CommandFailure
        ? error.status
        : error instanceof HttpException
          ? error.getStatus()
          : 500;
    const code =
      error instanceof CommandFailure
        ? error.code
        : (codes[status] ??
          (status >= 500 ? "INTERNAL_ERROR" : "REQUEST_FAILED"));
    const correlationId = randomUUID();
    this.adapters.httpAdapter.setHeader(response, "Cache-Control", "no-store");
    this.adapters.httpAdapter.setHeader(
      response,
      "X-Correlation-Id",
      correlationId,
    );
    this.adapters.httpAdapter.reply(response, { code, correlationId }, status);
  }
}
