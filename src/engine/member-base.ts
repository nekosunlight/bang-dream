// A member's base stats, before team and song bonuses.
// Sources: https://haneoka.com/en/guides/power/ and /guides/member-training/ (read 2026-12-30)
//
// Every part is floored on its own. Training and Awakening are taken from the maximum stat,
// not from the stat at the current level. The game stores some rates as single-precision
// floats, so a result can be one point above the game's (Haneoka shows this for one stat).
import type { PerStat } from "./team-power.ts";
import { assertInteger, EngineInputError, toSafeNumber } from "./validate.ts";

export interface BaseInput {
  /** Stats at the level cap. */
  max: PerStat;
  /** Share of the maximum at the current level, basis points. */
  levelRate: number;
  /** 1-5 */
  training: number;
  /** 1-5 */
  awakening: number;
  characterRank: number;
  /** Sum of every character's rank on the account. */
  totalCharacterRank: number;
}

/** +2.5% of the maximum for each stage after the first. */
function stageRate(field: string, stage: number): number {
  assertInteger(field, stage, 1);
  if (stage > 5) throw new EngineInputError(field, `must be 1-5, got ${stage}`);
  return (stage - 1) * 250;
}

/** [total rank needed, points per stat]. From 300 on, 5 more for every further 100. */
const TOTAL_RANK_BONUS = [[200, 40], [150, 35], [100, 30], [85, 25], [70, 20], [55, 15], [45, 10], [35, 5]] as const;

export function totalRankBonus(totalRank: number): number {
  assertInteger("totalCharacterRank", totalRank);
  if (totalRank >= 300) return 40 + Math.floor((totalRank - 200) / 100) * 5;
  return TOTAL_RANK_BONUS.find(([needed]) => totalRank >= needed)?.[1] ?? 0;
}

export function memberBase(input: BaseInput): PerStat {
  assertInteger("levelRate", input.levelRate);
  assertInteger("characterRank", input.characterRank, 1);
  const training = stageRate("training", input.training);
  const awakening = stageRate("awakening", input.awakening);
  const ranks = (input.characterRank - 1) * 5 + totalRankBonus(input.totalCharacterRank);
  const stat = (field: keyof PerStat) => {
    const max = input.max[field];
    assertInteger(field, max);
    const part = (rate: number) => (BigInt(max) * BigInt(rate)) / 10_000n;
    return toSafeNumber(field, part(input.levelRate) + part(training) + part(awakening) + BigInt(ranks));
  };
  return { performance: stat("performance"), technique: stat("technique"), visual: stat("visual") };
}
