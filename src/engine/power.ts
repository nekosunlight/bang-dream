// Total Power. Percentages are integer basis points (100 = 1%) to avoid float drift.
// Source: https://haneoka.com/en/guides/power/ (read 2026-12-30)

/** One bonus: floored on its own, always taken from the base, never from the running total. */
export function bonusPoints(base: number, basisPoints: number): number {
  return Math.floor((base * basisPoints) / 10_000);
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

export interface StatBreakdown {
  base: number;
  points: StatBonuses;
  total: number;
}

export function computeStat(base: number, bonuses: StatBonuses): StatBreakdown {
  const points: StatBonuses = {
    snapshot: bonusPoints(base, bonuses.snapshot),
    typeLink: bonusPoints(base, bonuses.typeLink),
    bandItems: bonusPoints(base, bonuses.bandItems),
    songAttribute: bonusPoints(base, bonuses.songAttribute),
    specialtyTag: bonusPoints(base, bonuses.specialtyTag),
    leader: bonusPoints(base, bonuses.leader),
  };
  const total = base + Object.values(points).reduce((sum, p) => sum + p, 0);
  return { base, points, total };
}

/** Snapshot stat % at a level: maximum % scaled by the level rate, both in basis points. */
export function snapshotRate(maxBasisPoints: number, levelRate: number): number {
  return Math.floor((maxBasisPoints * levelRate) / 10_000);
}
