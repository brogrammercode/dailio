import { createHash, randomBytes } from "node:crypto";
import {
  InvalidGoogleIdentity,
  type GoogleIdentityVerifier,
  type VerifiedGoogleIdentity,
} from "./google-identity.js";
import { verifiedEmailDigest } from "./email-proof.js";

export interface SignInIntentKey {
  readonly stateDigest: string;
  readonly browserBindingDigest: string;
}

export interface GoogleSignInStore {
  save(key: SignInIntentKey, nonce: string): Promise<void>;
  findPendingNonce(key: SignInIntentKey): Promise<string | undefined>;
  consumeAndBind(
    key: SignInIntentKey,
    identity: VerifiedGoogleIdentity,
  ): Promise<string | undefined>;
}

function digestOpaqueToken(token: unknown): string {
  if (
    typeof token !== "string" ||
    token.length !== 43 ||
    !/^[a-zA-Z0-9_-]+$/.test(token)
  ) {
    throw new InvalidGoogleIdentity();
  }
  return createHash("sha256").update(token).digest("hex");
}

export class GoogleSignIn {
  constructor(
    private readonly store: GoogleSignInStore,
    private readonly verifier: Pick<GoogleIdentityVerifier, "verify">,
  ) {}

  // The future HTTP/session module keeps this binding in its own secure client context.
  async start(
    browserBinding: string,
  ): Promise<{ state: string; nonce: string }> {
    const browserBindingDigest = digestOpaqueToken(browserBinding);
    const state = randomBytes(32).toString("base64url");
    const nonce = randomBytes(32).toString("base64url");
    await this.store.save(
      { stateDigest: digestOpaqueToken(state), browserBindingDigest },
      nonce,
    );
    return { state, nonce };
  }

  async finish(
    state: unknown,
    browserBinding: unknown,
    idToken: unknown,
  ): Promise<{ userId: string; emailProof?: string }> {
    const key = {
      stateDigest: digestOpaqueToken(state),
      browserBindingDigest: digestOpaqueToken(browserBinding),
    };
    const nonce = await this.store.findPendingNonce(key);
    if (!nonce) throw new InvalidGoogleIdentity();

    const identity = await this.verifier.verify(idToken, nonce);
    const userId = await this.store.consumeAndBind(key, identity);
    if (!userId) throw new InvalidGoogleIdentity();
    const emailProof = verifiedEmailDigest(identity.verifiedEmail);
    return { userId, ...(emailProof ? { emailProof } : {}) };
  }
}
