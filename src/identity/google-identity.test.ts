import { deepStrictEqual, rejects } from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import { test } from "node:test";
import { OAuth2Client } from "google-auth-library";
import {
  GoogleIdentityVerifier,
  InvalidGoogleIdentity,
} from "./google-identity.js";

const audience = "synthetic.apps.googleusercontent.com";
const nonce = "synthetic-server-nonce";
const keyId = "test-key";
const keys = generateKeyPairSync("rsa", { modulusLength: 2048 });

type FederatedSignonCertsResponse = Awaited<
  ReturnType<OAuth2Client["getFederatedSignonCertsAsync"]>
>;

class LocalCertificateClient extends OAuth2Client {
  override async getFederatedSignonCertsAsync(): Promise<FederatedSignonCertsResponse> {
    return {
      certs: {
        [keyId]: keys.publicKey
          .export({ type: "spki", format: "pem" })
          .toString(),
      },
      format: "PEM" as FederatedSignonCertsResponse["format"],
    };
  }
}

function signedToken(overrides: Record<string, unknown> = {}): string {
  const encode = (value: object) =>
    Buffer.from(JSON.stringify(value)).toString("base64url");
  const header = encode({ alg: "RS256", typ: "JWT", kid: keyId });
  const now = Math.floor(Date.now() / 1000);
  const claims = encode({
    iss: "accounts.google.com",
    aud: audience,
    sub: "synthetic-subject",
    email: "owner@example.test",
    email_verified: true,
    nonce,
    iat: now - 10,
    exp: now + 600,
    ...overrides,
  });
  const unsigned = `${header}.${claims}`;
  return `${unsigned}.${sign("RSA-SHA256", Buffer.from(unsigned), keys.privateKey).toString("base64url")}`;
}

test("maps signed Google subject and shares email only when verified", async () => {
  const verifier = new GoogleIdentityVerifier(
    audience,
    new LocalCertificateClient(),
  );
  deepStrictEqual(await verifier.verify(signedToken(), nonce), {
    issuer: "https://accounts.google.com",
    subject: "synthetic-subject",
    verifiedEmail: "owner@example.test",
  });
  deepStrictEqual(
    await verifier.verify(signedToken({ email_verified: false }), nonce),
    {
      issuer: "https://accounts.google.com",
      subject: "synthetic-subject",
    },
  );
});

test("rejects wrong audience, issuer, nonce, expiry and signature without leaking claims", async () => {
  const verifier = new GoogleIdentityVerifier(
    audience,
    new LocalCertificateClient(),
  );
  for (const token of [
    signedToken({ aud: "foreign-client" }),
    signedToken({ iss: "https://example.test" }),
    signedToken({ nonce: "wrong" }),
    signedToken({ exp: Math.floor(Date.now() / 1000) - 600 }),
    signedToken().replace(/[A-Za-z0-9_-]+$/, "invalid-signature"),
  ]) {
    await rejects(verifier.verify(token, nonce), InvalidGoogleIdentity);
  }
});
