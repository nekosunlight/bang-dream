// Total Power. Percentages are integer basis points (100 = 1%) to avoid float drift.
// Source: https://haneoka.com/en/guides/power/ (read 2026-12-30)
import { assertInteger, toSafeNumber } from "./validate.ts";

/** One bonus: floored on its own, always taken from the base, never from the running total. */
export function bonusPoints(base: number, basisPoints: number): number {
  assertInteger("base", base);
  assertInteger("basisPoints", basisPoints);
  return toSafeNumber("bonusPoints", (BigInt(base) * BigInt(basisPoints)) / 10_000n);
}

export interface StatBonuses {
  snapshot: number;
  typeLink: number;
  /** Sum of the band items first, then apply once. */
  bandItems: number;
  songAttribute: number;
  specialtyTag: number;
  /** Sum of all leader effects that hit this stat first, then apply once. */
  leader: number;
}

const BONUS_KEYS = ["snapshot", "typeLink", "bandItems", "songAttribute", "specialtyTag", "leader"] as const satisfies readonly (keyof StatBonuses)[];

export interface StatBreakdown {
  base: number;
  points: StatBonuses;
  total: number;
}

export function computeStat(base: number, bonuses: StatBonuses): StatBreakdown {
  assertInteger("base", base);
  for (const key of BONUS_KEYS) assertInteger(key, bonuses[key]);
  const points: StatBonuses = {
    snapshot: bonusPoints(base, bonuses.snapshot),
    typeLink: bonusPoints(base, bonuses.typeLink),
    bandItems: bonusPoints(base, bonuses.bandItems),
    songAttribute: bonusPoints(base, bonuses.songAttribute),
    specialtyTag: bonusPoints(base, bonuses.specialtyTag),
    leader: bonusPoints(base, bonuses.leader),
  };
  const total = toSafeNumber("total", BONUS_KEYS.reduce((sum, key) => sum + BigInt(points[key]), BigInt(base)));
  return { base, points, total };
}

/** Snapshot stat % at a level: maximum % scaled by the level rate, both in basis points. */
export function snapshotRate(maxBasisPoints: number, levelRate: number): number {
  assertInteger("maxBasisPoints", maxBasisPoints);
  assertInteger("levelRate", levelRate);
  return toSafeNumber("snapshotRate", (BigInt(maxBasisPoints) * BigInt(levelRate)) / 10_000n);
}
