import { createHash } from "node:crypto";

export function verifiedEmailDigest(email: string | undefined) {
  const normalized = email?.trim().toLowerCase();
  if (
    normalized &&
    normalized.length <= 254 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)
  )
    return createHash("sha256").update(normalized).digest("hex");
}
