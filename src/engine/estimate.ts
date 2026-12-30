// Song score ESTIMATES. These are not in-game scores and must always be labelled as estimates.
//
// The per-note formula is the tested one in score.ts. What is assumed here:
// - every note is PERFECT and the combo never breaks;
// - full notes and tenth notes (slide ticks, traces) are spread evenly, because no chart is loaded;
// - notes on the same beat are treated as consecutive;
// - GEKISO ranking, LUCK RUSH and skills are left out. Skills are estimated separately.
import { comboBonus, convertedNoteCount, noteScore } from "./score.ts";
import { assertInteger, EngineInputError, toSafeNumber } from "./validate.ts";

export interface ChartNotes {
  chartLevel: number;
  fullNotes: number;
  tenthNotes: number;
}

export interface ScoreEstimate {
  score: number;
  /** Bounds over every possible order of full and tenth notes. */
  lowest: number;
  highest: number;
}

export function estimateFullCombo(totalPower: number, chart: ChartNotes): ScoreEstimate {
  const { chartLevel, fullNotes, tenthNotes } = chart;
  const song = { totalPower, chartLevel, convertedNoteCount: convertedNoteCount(fullNotes, tenthNotes) };
  assertInteger("convertedNoteCount", song.convertedNoteCount, 1);
  const notes = fullNotes + tenthNotes;

  const cache = new Map<string, number>();
  const points = (weightTenths: 1 | 10, comboBefore: number) => {
    const key = `${weightTenths}:${comboBonus(comboBefore)}`;
    let value = cache.get(key);
    if (value === undefined) {
      value = noteScore(song, { weightTenths, judgement: "PERFECT", comboBefore });
      cache.set(key, value);
    }
    return value;
  };
  const total = (isFull: (index: number) => boolean) => {
    let sum = 0;
    for (let index = 0; index < notes; index++) sum += points(isFull(index) ? 10 : 1, index);
    return toSafeNumber("estimate", BigInt(sum));
  };

  // Late notes have a higher combo bonus, so full notes last is the most, full notes first the least.
  return {
    score: total((i) => Math.floor(((i + 1) * fullNotes) / notes) > Math.floor((i * fullNotes) / notes)),
    lowest: total((i) => i < fullNotes),
    highest: total((i) => i >= tenthNotes),
  };
}

/** Extra points from one activation of a score skill, as if points arrived evenly over the song. */
export function estimateSkillGain(score: number, skill: { basisPoints: number; durationMs: number }, songLengthMs: number): number {
  assertInteger("score", score);
  assertInteger("basisPoints", skill.basisPoints);
  assertInteger("durationMs", skill.durationMs, 1);
  assertInteger("songLengthMs", songLengthMs, 1);
  if (skill.durationMs > songLengthMs) throw new EngineInputError("durationMs", "is longer than the song");
  return toSafeNumber("skillGain", (BigInt(score) * BigInt(skill.basisPoints) * BigInt(skill.durationMs)) / (10_000n * BigInt(songLengthMs)));
}
