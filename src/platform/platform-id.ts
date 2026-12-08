const epochLimit = 9_223_372_036_854_775_807n; // PostgreSQL BIGINT
const format = /^(0|[1-9][0-9]*)([A-Z]+)(?![\s\S])/;

export function formatPlatformId(
  epochMilliseconds: bigint,
  sequence: bigint,
): string {
  if (
    epochMilliseconds < 0n ||
    epochMilliseconds > epochLimit ||
    sequence < 1n
  ) {
    throw new RangeError("Platform ID components are out of range");
  }

  let remaining = sequence;
  let suffix = "";
  while (remaining > 0n) {
    remaining -= 1n;
    suffix = String.fromCharCode(65 + Number(remaining % 26n)) + suffix;
    remaining /= 26n;
  }

  return `${epochMilliseconds}${suffix}`;
}

export function isPlatformId(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const epoch = format.exec(value)?.[1];
  return (
    epoch !== undefined && epoch.length <= 19 && BigInt(epoch) <= epochLimit
  );
}
