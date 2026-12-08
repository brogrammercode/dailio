import { randomBytes } from "node:crypto";
import type { ServerResponse } from "node:http";
import {
  Body,
  Controller,
  ForbiddenException,
  Header,
  Headers,
  HttpCode,
  Inject,
  Module,
  Post,
  Res,
  UnauthorizedException,
  type DynamicModule,
} from "@nestjs/common";
import type { ApplicationSessions } from "./application-sessions.js";
import { InvalidGoogleIdentity } from "./google-identity.js";
import type { GoogleSignIn } from "./google-sign-in.js";

const identityOptions = Symbol("identity-http");
const browserBindingCookie = "__Host-op-binding";
const accessCookie = "__Host-op-access";
const refreshCookie = "__Host-op-refresh";

export interface IdentityHttpOptions {
  readonly browserOrigin: string;
  readonly signIn: Pick<GoogleSignIn, "start" | "finish">;
  readonly sessions: Pick<
    ApplicationSessions,
    "issue" | "authenticate" | "rotate" | "revokeByRefresh" | "revokeAll"
  >;
}

function field(body: unknown, name: string): unknown {
  return typeof body === "object" && body !== null && Object.hasOwn(body, name)
    ? (body as Record<string, unknown>)[name]
    : undefined;
}

function readCookie(
  header: string | undefined,
  name: string,
): string | undefined {
  const prefix = name + "=";
  const matches = header
    ?.split(";")
    .map((part) => part.trim())
    .filter((part) => part.startsWith(prefix));
  if (matches?.length !== 1) return;
  const token = matches[0]?.slice(prefix.length);
  if (token?.length === 43 && /^[A-Za-z0-9_-]+$/.test(token)) return token;
}

function protectedCookie(name: string, value: string, expires = false): string {
  return `${name}=${value}; Path=/; Secure; HttpOnly; SameSite=Strict${expires ? "; Max-Age=0" : ""}`;
}

export function readBrowserAccessCookie(header: string | undefined) {
  return readCookie(header, accessCookie);
}

function sessionCookies(
  response: ServerResponse,
  tokens: { accessToken: string; refreshToken: string },
): void {
  response.setHeader("Set-Cookie", [
    protectedCookie(accessCookie, tokens.accessToken),
    protectedCookie(refreshCookie, tokens.refreshToken),
  ]);
}

function clearCookies(response: ServerResponse): void {
  response.setHeader(
    "Set-Cookie",
    [accessCookie, refreshCookie, browserBindingCookie].map((name) =>
      protectedCookie(name, "", true),
    ),
  );
}

async function finishSignIn(
  options: IdentityHttpOptions,
  input: unknown,
  binding: unknown,
) {
  try {
    const { userId, emailProof } = await options.signIn.finish(
      field(input, "state"),
      binding,
      field(input, "idToken"),
    );
    return await options.sessions.issue(userId, emailProof);
  } catch (error) {
    if (error instanceof InvalidGoogleIdentity)
      throw new UnauthorizedException();
    throw error;
  }
}

async function requireCurrentUser(
  options: IdentityHttpOptions,
  token: unknown,
) {
  const actor = await options.sessions.authenticate(token);
  if (!actor) throw new UnauthorizedException();
  return actor;
}

@Controller({ path: "identity/browser", version: "1" })
class BrowserIdentityController {
  constructor(
    @Inject(identityOptions) private readonly options: IdentityHttpOptions,
  ) {}

  private checkOrigin(origin: unknown): void {
    if (origin !== this.options.browserOrigin) throw new ForbiddenException();
  }

  @Post("intents")
  @Header("Cache-Control", "no-store")
  async start(
    @Headers("origin") origin: string | undefined,
    @Headers("cookie") cookies: string | undefined,
    @Res({ passthrough: true }) response: ServerResponse,
  ) {
    this.checkOrigin(origin);
    const existing = readCookie(cookies, browserBindingCookie);
    const binding = existing ?? randomBytes(32).toString("base64url");
    const intent = await this.options.signIn.start(binding);
    if (!existing)
      response.setHeader(
        "Set-Cookie",
        protectedCookie(browserBindingCookie, binding),
      );
    return intent;
  }

  @Post("finish")
  @HttpCode(204)
  @Header("Cache-Control", "no-store")
  async finish(
    @Headers("origin") origin: string | undefined,
    @Headers("cookie") cookies: string | undefined,
    @Body() input: unknown,
    @Res({ passthrough: true }) response: ServerResponse,
  ): Promise<void> {
    this.checkOrigin(origin);
    sessionCookies(
      response,
      await finishSignIn(
        this.options,
        input,
        readCookie(cookies, browserBindingCookie),
      ),
    );
  }

  @Post("refresh")
  @HttpCode(204)
  @Header("Cache-Control", "no-store")
  async refresh(
    @Headers("origin") origin: string | undefined,
    @Headers("cookie") cookies: string | undefined,
    @Res({ passthrough: true }) response: ServerResponse,
  ): Promise<void> {
    this.checkOrigin(origin);
    const tokens = await this.options.sessions.rotate(
      readCookie(cookies, refreshCookie),
    );
    if (!tokens) throw new UnauthorizedException();
    sessionCookies(response, tokens);
  }

  @Post("logout")
  @HttpCode(204)
  @Header("Cache-Control", "no-store")
  async logout(
    @Headers("origin") origin: string | undefined,
    @Headers("cookie") cookies: string | undefined,
    @Res({ passthrough: true }) response: ServerResponse,
  ): Promise<void> {
    this.checkOrigin(origin);
    await this.options.sessions.revokeByRefresh(
      readCookie(cookies, refreshCookie),
    );
    clearCookies(response);
  }

  @Post("logout-all")
  @HttpCode(204)
  @Header("Cache-Control", "no-store")
  async logoutAll(
    @Headers("origin") origin: string | undefined,
    @Headers("cookie") cookies: string | undefined,
    @Res({ passthrough: true }) response: ServerResponse,
  ): Promise<void> {
    this.checkOrigin(origin);
    const { userId } = await requireCurrentUser(
      this.options,
      readCookie(cookies, accessCookie),
    );
    await this.options.sessions.revokeAll(userId);
    clearCookies(response);
  }
}

@Controller({ path: "identity/mobile", version: "1" })
class MobileIdentityController {
  constructor(
    @Inject(identityOptions) private readonly options: IdentityHttpOptions,
  ) {}

  @Post("intents")
  @Header("Cache-Control", "no-store")
  async start(@Body() input: unknown) {
    const binding = field(input, "clientBinding");
    if (typeof binding !== "string") throw new UnauthorizedException();
    try {
      return await this.options.signIn.start(binding);
    } catch (error) {
      if (error instanceof InvalidGoogleIdentity)
        throw new UnauthorizedException();
      throw error;
    }
  }

  @Post("finish")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  finish(@Body() input: unknown) {
    return finishSignIn(this.options, input, field(input, "clientBinding"));
  }

  @Post("refresh")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async refresh(@Body() input: unknown) {
    const tokens = await this.options.sessions.rotate(
      field(input, "refreshToken"),
    );
    if (!tokens) throw new UnauthorizedException();
    return tokens;
  }

  @Post("logout")
  @HttpCode(204)
  @Header("Cache-Control", "no-store")
  async logout(@Body() input: unknown): Promise<void> {
    await this.options.sessions.revokeByRefresh(field(input, "refreshToken"));
  }

  @Post("logout-all")
  @HttpCode(204)
  @Header("Cache-Control", "no-store")
  async logoutAll(
    @Headers("authorization") authorization: unknown,
  ): Promise<void> {
    const token =
      typeof authorization === "string"
        ? /^Bearer ([A-Za-z0-9_-]{43})$/i.exec(authorization)?.[1]
        : undefined;
    const { userId } = await requireCurrentUser(this.options, token);
    await this.options.sessions.revokeAll(userId);
  }
}

@Module({})
export class IdentityHttpModule {
  static register(options: IdentityHttpOptions): DynamicModule {
    const origin = new URL(options.browserOrigin);
    if (
      origin.protocol !== "https:" ||
      origin.origin !== options.browserOrigin
    ) {
      throw new Error("Identity browser origin must be an HTTPS origin");
    }
    return {
      module: IdentityHttpModule,
      controllers: [BrowserIdentityController, MobileIdentityController],
      providers: [{ provide: identityOptions, useValue: options }],
    };
  }
}
