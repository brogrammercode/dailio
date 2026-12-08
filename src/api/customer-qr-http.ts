import {
  Body,
  Controller,
  Get,
  Header,
  Headers,
  HttpCode,
  Inject,
  Module,
  NotFoundException,
  Param,
  Post,
  Query,
  UnauthorizedException,
  type DynamicModule,
} from "@nestjs/common";
import { associateDirectoryPerson } from "../business/directory.js";
import {
  customerFormOffer,
  submitCustomerForm,
} from "../configuration/customer-forms.js";
import type { ApplicationSessions } from "../identity/application-sessions.js";
import { readBrowserAccessCookie } from "../identity/identity-http.js";
import {
  withVerifiedBusinessContext,
  type BusinessTransaction,
} from "../platform/business-transaction.js";
import {
  withPostgresTransaction,
  type PostgresPool,
} from "../platform/postgres-transaction.js";
import { CommandFailure } from "../platform/protected-commands.js";
import { isPlatformId } from "../platform/platform-id.js";

const token = Symbol("customer-qr-http");
const qr =
  /^([bmp])-([0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/;
const routes = {
  b: "SELECT id AS business_id,id FROM op.businesses WHERE customer_qr=$1::uuid",
  p: "SELECT business_id,id FROM op.business_people WHERE customer_qr=$1::uuid",
  m: "SELECT business_id,id FROM op.module_qr_purposes WHERE customer_qr=$1::uuid",
} as const;

export interface CustomerQrOptions {
  browserOrigin: string;
  lookupPool: PostgresPool;
  businessPool: PostgresPool;
  sessions: Pick<ApplicationSessions, "authenticate">;
}

function unavailable(): never {
  throw new NotFoundException();
}

async function resolveQr(pool: PostgresPool, code: string) {
  const [, kind, value] = qr.exec(code) ?? [];
  if (kind !== "b" && kind !== "m" && kind !== "p") return unavailable();
  return withPostgresTransaction(pool, async (tx) => {
    await tx.query("SELECT set_config('dailio.customer_qr',$1,true)", [value]);
    const row = (
      await tx.query<{ business_id: string; id: string }>(routes[kind], [value])
    ).rows[0];
    if (!row) return unavailable();
    return { kind, businessId: row.business_id, id: row.id };
  });
}

async function publicBusiness(tx: BusinessTransaction) {
  const row = (
    await tx.query<{ name: string }>(
      "SELECT name FROM op.businesses WHERE id=$1 AND status='active'",
      [tx.businessId],
    )
  ).rows[0];
  if (!row) return unavailable();
  return row.name;
}

@Controller({ path: "customer/qr/:code", version: "1" })
class CustomerQrController {
  constructor(@Inject(token) private readonly options: CustomerQrOptions) {}

  @Get()
  @Header("Cache-Control", "no-store")
  @Header("Referrer-Policy", "no-referrer")
  async publicEntry(@Param("code") code: string, @Query() query: object) {
    if (Object.keys(query).length) return unavailable();
    const entry = await resolveQr(this.options.lookupPool, code);
    return withVerifiedBusinessContext(
      this.options.businessPool,
      { businessId: entry.businessId, actorId: "", caller: "customer-qr" },
      async (tx) => ({ businessName: await publicBusiness(tx) }),
    );
  }

  @Post("continue")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  @Header("Referrer-Policy", "no-referrer")
  async continue(
    @Param("code") code: string,
    @Headers("origin") origin: string | undefined,
    @Headers("cookie") cookie: string | undefined,
    @Query() query: object,
    @Body() body: unknown,
  ) {
    if (origin !== this.options.browserOrigin)
      throw new CommandFailure(403, "FORBIDDEN");
    if (
      Object.keys(query).length ||
      (body !== undefined &&
        (typeof body !== "object" ||
          body === null ||
          Array.isArray(body) ||
          Object.keys(body).length))
    )
      throw new CommandFailure(422, "VALIDATION_FAILED");
    const session = await this.options.sessions.authenticate(
      readBrowserAccessCookie(cookie),
    );
    if (!session || !isPlatformId(session.userId))
      throw new UnauthorizedException();
    const entry = await resolveQr(this.options.lookupPool, code);
    return withVerifiedBusinessContext(
      this.options.businessPool,
      {
        businessId: entry.businessId,
        actorId: session.userId,
        caller: "customer-qr",
      },
      async (tx) => {
        const businessName = await publicBusiness(tx);
        // Order association and capacity checks with scoped directory changes.
        await tx.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [
          "op:directory:" + tx.businessId,
        ]);
        const blocked = await tx.query(
          "SELECT 1 FROM op.business_people WHERE business_id=$1 AND user_id=$2 AND blocked_at IS NOT NULL",
          [tx.businessId, tx.actorId],
        );
        if (blocked.rowCount)
          return { businessName, state: "account-unavailable" };
        let targetId: string | undefined;
        let form: { label: string } | undefined;
        if (entry.kind === "p") {
          const target = (
            await tx.query<{ archived_at: Date | null; eligible: boolean }>(
              `SELECT archived_at,EXISTS (
              SELECT 1 FROM op.person_capacities WHERE business_id=$1 AND entity_id=$2 AND capacity='customer' AND active
            ) AS eligible FROM op.business_people WHERE business_id=$1 AND id=$2`,
              [tx.businessId, entry.id],
            )
          ).rows[0];
          // Archived links fall back to the same Business's unified experience.
          if (target && !target.archived_at) {
            if (!target.eligible)
              return { businessName, state: "account-unavailable" };
            targetId = entry.id;
          }
        } else if (entry.kind === "m") {
          form = (
            await tx.query<{ label: string }>(
              `SELECT purpose.label FROM op.module_qr_purposes AS purpose
             JOIN op.module_activations AS active USING (business_id,module_id)
             WHERE purpose.business_id=$1 AND purpose.id=$2 AND active.disabled_at IS NULL`,
              [tx.businessId, entry.id],
            )
          ).rows[0];
        }
        const match = await associateDirectoryPerson(tx, {
          ...(session.emailProof ? { emailProof: session.emailProof } : {}),
          ...(targetId ? { targetId } : {}),
        });
        if (
          match.status === "review-required" ||
          (targetId && match.status !== "linked")
        )
          return { businessName, state: "account-unavailable" };
        if (form && match.status === "linked") {
          const offer = await customerFormOffer(tx, entry.id);
          return {
            businessName,
            state: "ready",
            purpose: "custom-form",
            label: form.label,
            ...(offer ? { actions: [offer] } : {}),
          };
        }
        return { businessName, state: "ready", purpose: "unified" };
      },
    );
  }

  @Post("actions")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async action(
    @Param("code") code: string,
    @Headers("origin") origin: string | undefined,
    @Headers("cookie") cookie: string | undefined,
    @Headers("idempotency-key") key: unknown,
    @Query() query: object,
    @Body() body: unknown,
  ) {
    if (origin !== this.options.browserOrigin)
      throw new CommandFailure(403, "FORBIDDEN");
    if (Object.keys(query).length)
      throw new CommandFailure(422, "VALIDATION_FAILED");
    const session = await this.options.sessions.authenticate(
      readBrowserAccessCookie(cookie),
    );
    if (!session || !isPlatformId(session.userId))
      throw new UnauthorizedException();
    const entry = await resolveQr(this.options.lookupPool, code);
    if (entry.kind !== "m") throw new CommandFailure(403, "FORBIDDEN");
    return withVerifiedBusinessContext(
      this.options.businessPool,
      {
        businessId: entry.businessId,
        actorId: session.userId,
        caller: "customer-qr",
      },
      async (tx) => {
        await tx.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [
          "op:directory:" + tx.businessId,
        ]);
        await publicBusiness(tx);
        const person = (
          await tx.query<{ id: string }>(
            `SELECT person.id FROM op.business_people AS person JOIN op.person_capacities AS capacity
           ON capacity.business_id=person.business_id AND capacity.entity_id=person.id
         WHERE person.business_id=$1 AND person.user_id=$2 AND person.archived_at IS NULL AND person.blocked_at IS NULL
           AND capacity.capacity='customer' AND capacity.active`,
            [tx.businessId, tx.actorId],
          )
        ).rows[0];
        const purpose = (
          await tx.query<{ id: string; moduleId: string }>(
            "SELECT id,module_id AS \"moduleId\" FROM op.module_qr_purposes WHERE business_id=$1 AND id=$2 AND purpose='custom-form'",
            [tx.businessId, entry.id],
          )
        ).rows[0];
        if (!person || !purpose) throw new CommandFailure(403, "FORBIDDEN");
        return submitCustomerForm(tx, purpose, person.id, key, body);
      },
    );
  }
}

@Module({})
export class CustomerQrHttpModule {
  static register(options: CustomerQrOptions): DynamicModule {
    return {
      module: CustomerQrHttpModule,
      controllers: [CustomerQrController],
      providers: [{ provide: token, useValue: options }],
    };
  }
}
