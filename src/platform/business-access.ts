import { isPlatformId } from "./platform-id.js";

export type CommandCaller =
  | "operator"
  | "customer-qr"
  | "representative"
  | "workflow"
  | "import"
  | "provider-event";

// Produced by a server-side authority resolver. Never deserialize as a request DTO.
export interface BusinessAuthority {
  readonly actorId: string;
  readonly businessId: string;
  readonly caller: CommandCaller;
  readonly active: boolean;
  readonly effectivePermissions: ReadonlySet<string>;
}

export interface BusinessCommandAccess {
  readonly permission: string;
  readonly allowedCallers: readonly CommandCaller[];
}

export class BusinessAccessDenied extends Error {
  constructor() {
    super("Business command access denied");
  }
}

export class BusinessAccess {
  readonly #businessId: string;
  readonly #actorId: string;
  readonly #caller: CommandCaller;

  private constructor(
    businessId: string,
    actorId: string,
    caller: CommandCaller,
  ) {
    this.#businessId = businessId;
    this.#actorId = actorId;
    this.#caller = caller;
  }

  static authorize(
    authority: BusinessAuthority,
    requestedBusinessId: unknown,
    command: BusinessCommandAccess,
  ): BusinessAccess {
    if (
      authority.active !== true ||
      !isPlatformId(requestedBusinessId) ||
      !isPlatformId(authority.actorId) ||
      authority.businessId !== requestedBusinessId ||
      !command.allowedCallers.includes(authority.caller) ||
      !authority.effectivePermissions.has(command.permission)
    ) {
      throw new BusinessAccessDenied();
    }

    return new BusinessAccess(
      requestedBusinessId,
      authority.actorId,
      authority.caller,
    );
  }

  get businessId(): string {
    return this.#businessId;
  }

  get caller(): CommandCaller {
    return this.#caller;
  }

  get actorId(): string {
    return this.#actorId;
  }
}
