// Input checks shared by the engines. Bad input throws; it is never clamped or read as 0.

export class EngineInputError extends RangeError {
  readonly field: string;

  constructor(field: string, message: string) {
    super(`${field}: ${message}`);
    this.name = "EngineInputError";
    this.field = field;
  }
}

/** Accepts only a real, safe integer >= min. Rejects null, NaN, Infinity, fractions and strings. */
export function assertInteger(field: string, value: unknown, min = 0): asserts value is number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new EngineInputError(field, `expected a number, got ${value === null ? "null (unknown)" : String(value)}`);
  }
  if (!Number.isSafeInteger(value)) {
    throw new EngineInputError(field, `expected a safe integer, got ${value}`);
  }
  if (value < min) {
    throw new EngineInputError(field, `must be at least ${min}, got ${value}`);
  }
}

/** Converts an exact result back to a number, or throws if precision would be lost. */
export function toSafeNumber(field: string, value: bigint): number {
  const result = Number(value);
  if (!Number.isSafeInteger(result)) {
    throw new EngineInputError(field, `result ${value} is too large to represent exactly`);
  }
  return result;
}
