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
  UnauthorizedException,
  type DynamicModule,
} from "@nestjs/common";
import { currentRepresentativeScopes } from "../business/representative-grants.js";
import type { ApplicationSessions } from "../identity/application-sessions.js";
import { readBrowserAccessCookie } from "../identity/identity-http.js";
import {
  withVerifiedBusinessContext,
  type BusinessTransaction,
} from "../platform/business-transaction.js";
import { isPlatformId } from "../platform/platform-id.js";
import type { PostgresPool } from "../platform/postgres-transaction.js";
import {
  CommandFailure,
  type ProtectedCommands,
} from "../platform/protected-commands.js";

const token = Symbol("representative-configuration-http");
export interface RepresentativeConfigurationOptions {
  browserOrigin: string;
  pool: PostgresPool;
  sessions: Pick<ApplicationSessions, "authenticate">;
  isActiveRepresentative(userId: string): Promise<boolean>;
  commands: Pick<ProtectedCommands, "dispatch">;
}

function forbidden(): never {
  throw new CommandFailure(403, "FORBIDDEN");
}

async function requireRead(tx: BusinessTransaction) {
  const grant = await currentRepresentativeScopes(tx);
  if (!grant?.scopes.includes("configuration.read")) return forbidden();
  return grant;
}

@Controller({
  path: "representative/businesses/:businessId/configuration",
  version: "1",
})
class RepresentativeConfigurationController {
  constructor(
    @Inject(token) private readonly options: RepresentativeConfigurationOptions,
  ) {}

  private async actor(cookies: string | undefined, businessId: string) {
    const session = await this.options.sessions.authenticate(
      readBrowserAccessCookie(cookies),
    );
    if (!session) throw new UnauthorizedException();
    if (
      !isPlatformId(session.userId) ||
      !isPlatformId(businessId) ||
      !(await this.options.isActiveRepresentative(session.userId))
    )
      return forbidden();
    return {
      userId: session.userId,
      caller: "representative",
      active: true,
    } as const;
  }

  @Get()
  @Header("Cache-Control", "no-store")
  async modules(
    @Param("businessId") businessId: string,
    @Headers("cookie") cookies: string | undefined,
  ) {
    const actor = await this.actor(cookies, businessId);
    return withVerifiedBusinessContext(
      this.options.pool,
      { businessId, actorId: actor.userId, caller: actor.caller },
      async (tx) => {
        const grant = await requireRead(tx);
        const business = (
          await tx.query<{ name: string }>(
            "SELECT name FROM op.businesses WHERE id=$1 AND status IN ('draft','active')",
            [tx.businessId],
          )
        ).rows[0];
        if (!business) return forbidden();
        const modules = (
          await tx.query<{ id: string; label: string }>(
            `SELECT DISTINCT ON (module_id) module_id AS id,label FROM op.module_revisions
         WHERE business_id=$1 ORDER BY module_id,revision DESC LIMIT 100`,
            [tx.businessId],
          )
        ).rows;
        return { businessName: business.name, scopes: grant.scopes, modules };
      },
    );
  }

  @Get("modules/:moduleId")
  @Header("Cache-Control", "no-store")
  async module(
    @Param("businessId") businessId: string,
    @Param("moduleId") moduleId: string,
    @Headers("cookie") cookies: string | undefined,
  ) {
    const actor = await this.actor(cookies, businessId);
    if (!isPlatformId(moduleId)) return forbidden();
    return withVerifiedBusinessContext(
      this.options.pool,
      { businessId, actorId: actor.userId, caller: actor.caller },
      async (tx) => {
        const grant = await requireRead(tx);
        const header = (
          await tx.query<{
            label: string;
            version: number;
            publishedVersion: number | null;
          }>(
            `SELECT draft.label,draft.revision AS version,
          (SELECT max(revision) FROM op.module_publications WHERE business_id=$1 AND module_id=$2) AS "publishedVersion"
         FROM op.module_revisions AS draft JOIN op.businesses AS business ON business.id=draft.business_id
         WHERE draft.business_id=$1 AND draft.module_id=$2 AND business.status IN ('draft','active')
         ORDER BY draft.revision DESC LIMIT 1`,
            [tx.businessId, moduleId],
          )
        ).rows[0];
        if (!header) return forbidden();
        const types = (
          await tx.query<{ id: string; label: string }>(
            "SELECT id,label FROM op.custom_record_types WHERE business_id=$1 AND module_id=$2 ORDER BY id LIMIT 32",
            [tx.businessId, moduleId],
          )
        ).rows;
        const fields = (
          await tx.query<{
            id: string;
            typeId: string;
            label: string;
            kind: string;
            required: boolean;
          }>(
            `SELECT field.id,field.record_type_id AS "typeId",field.kind, revision.fields->field.id->>'label' AS label,
          coalesce((revision.fields->field.id->>'required')::boolean,false) AS required
         FROM op.module_fields AS field JOIN op.module_revisions AS revision USING (business_id,module_id)
         WHERE field.business_id=$1 AND field.module_id=$2 AND revision.revision=$3
           AND (revision.fields->field.id->>'archived')::boolean=false ORDER BY field.id LIMIT 128`,
            [tx.businessId, moduleId, header.version],
          )
        ).rows;
        const customerPurposes = (
          await tx.query<{
            id: string;
            label: string;
            path: string;
            released: boolean;
          }>(
            `SELECT purpose.id,purpose.label,'/q/m-' || purpose.customer_qr::text AS path,
             EXISTS(SELECT 1 FROM op.customer_form_releases AS release
               WHERE release.business_id=purpose.business_id AND release.purpose_id=purpose.id AND release.revision=$3) AS released
           FROM op.module_qr_purposes AS purpose WHERE purpose.business_id=$1 AND purpose.module_id=$2 ORDER BY purpose.id LIMIT 32`,
            [tx.businessId, moduleId, header.version],
          )
        ).rows;
        return {
          id: moduleId,
          ...header,
          scopes: grant.scopes,
          types,
          fields,
          customerPurposes,
        };
      },
    );
  }

  @Post("commands/:name")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async submit(
    @Param("businessId") businessId: string,
    @Param("name") name: string,
    @Headers("cookie") cookies: string | undefined,
    @Headers("origin") origin: string | undefined,
    @Headers("idempotency-key") key: unknown,
    @Body() input: unknown,
  ) {
    if (origin !== this.options.browserOrigin) return forbidden();
    return this.options.commands.dispatch(
      await this.actor(cookies, businessId),
      businessId,
      name,
      key,
      input,
    );
  }
}

@Module({})
export class RepresentativeConfigurationHttpModule {
  static register(options: RepresentativeConfigurationOptions): DynamicModule {
    return {
      module: RepresentativeConfigurationHttpModule,
      controllers: [RepresentativeConfigurationController],
      providers: [{ provide: token, useValue: options }],
    };
  }
}
