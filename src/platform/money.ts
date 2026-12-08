const minorUnitMax = 9_223_372_036_854_775_807n;
const minorUnitMin = -9_223_372_036_854_775_808n;
const minorUnitPattern = /^(0|-?[1-9][0-9]{0,18})(?![\s\S])/;

function requireStorableMinorUnits(value: bigint): bigint {
  if (value < minorUnitMin || value > minorUnitMax) {
    throw new RangeError("Money amount exceeds the minor-unit range");
  }
  return value;
}

export class InrMoney {
  private constructor(readonly minorUnits: bigint) {}

  static fromWire(currency: unknown, minorUnits: unknown): InrMoney {
    if (
      currency !== "INR" ||
      typeof minorUnits !== "string" ||
      !minorUnitPattern.test(minorUnits)
    ) {
      throw new TypeError("Expected INR and a canonical minor-unit string");
    }
    return new InrMoney(requireStorableMinorUnits(BigInt(minorUnits)));
  }

  add(other: InrMoney): InrMoney {
    return new InrMoney(
      requireStorableMinorUnits(this.minorUnits + other.minorUnits),
    );
  }

  toWire(): { currency: "INR"; minorUnits: string } {
    return { currency: "INR", minorUnits: this.minorUnits.toString() };
  }
}
