import { OAuth2Client } from "google-auth-library";

export interface VerifiedGoogleIdentity {
  readonly issuer: "https://accounts.google.com";
  readonly subject: string;
  readonly verifiedEmail?: string;
}

export class InvalidGoogleIdentity extends Error {
  constructor() {
    super("Google identity verification failed");
  }
}

export class GoogleIdentityVerifier {
  constructor(
    private readonly clientId: string,
    private readonly google: Pick<
      OAuth2Client,
      "verifyIdToken"
    > = new OAuth2Client(),
  ) {
    if (!clientId.trim())
      throw new TypeError("Google audience must be configured");
  }

  // The caller owns the sign-in intent and consumes its server-stored nonce once.
  async verify(
    idToken: unknown,
    expectedNonce: string,
  ): Promise<VerifiedGoogleIdentity> {
    if (typeof idToken !== "string" || !idToken || !expectedNonce) {
      throw new InvalidGoogleIdentity();
    }

    const ticket = await this.google
      .verifyIdToken({ idToken, audience: this.clientId })
      .catch(() => {
        throw new InvalidGoogleIdentity();
      });
    const claims = ticket.getPayload();
    if (
      !claims?.sub ||
      claims.sub.length > 255 ||
      claims.nonce !== expectedNonce ||
      (claims.iss !== "https://accounts.google.com" &&
        claims.iss !== "accounts.google.com")
    ) {
      throw new InvalidGoogleIdentity();
    }

    return {
      issuer: "https://accounts.google.com",
      subject: claims.sub,
      ...(claims.email_verified === true && claims.email
        ? { verifiedEmail: claims.email }
        : {}),
    };
  }
}
