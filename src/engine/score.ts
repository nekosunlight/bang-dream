// Per-note score. Exact integer arithmetic (BigInt), floored per note.
// Source: https://haneoka.com/en/guides/note-score/ (read 2026-12-30)
// Judgement, weight and normal-combo values cross-checked against Haneoka's Cassiopeia code.
import { assertInteger, EngineInputError, toSafeNumber } from "./validate.ts";

export type Judgement = "JUST" | "PERFECT" | "GREAT" | "GOOD" | "BAD" | "MISS";

/** Basis points. */
const JUDGEMENT: Record<Judgement, number> = {
  JUST: 23_000, PERFECT: 10_000, GREAT: 8_000, GOOD: 5_000, BAD: 0, MISS: 0,
};

/** +1% per 10 up to 100, then +0.5% per 10, max 30% at 500. */
export function comboBonus(combo: number): number {
  assertInteger("combo", combo);
  const first = Math.min(Math.floor(combo / 10), 10);
  const second = Math.min(Math.max(Math.floor((combo - 100) / 10), 0), 40);
  return first * 100 + second * 50;
}

/** +1% per 10 up to 200, then +0.5% per 10, max 30% at 400. */
export function gekisoComboBonus(combo: number): number {
  assertInteger("gekisoCombo", combo);
  const first = Math.min(Math.floor(combo / 10), 20);
  const second = Math.min(Math.max(Math.floor((combo - 200) / 10), 0), 20);
  return first * 100 + second * 50;
}

export interface SongScale {
  totalPower: number;
  chartLevel: number;
  /** ceil(sum of note weights) over the whole chart. */
  convertedNoteCount: number;
}

export interface NoteEvent {
  /** 10 = full note, 1 = mid-slide / trace note. */
  weightTenths: 1 | 10;
  judgement: Judgement;
  /** Combo as it stood before this beat. */
  comboBefore: number;
  /** Combo inside a GEKISO COMBO section, before this beat. */
  gekisoComboBefore?: number;
  /** Sum of active score-skill percentages, basis points. */
  skillBonus?: number;
  inRush?: boolean;
}

export function convertedNoteCount(fullNotes: number, tenthNotes: number): number {
  assertInteger("fullNotes", fullNotes);
  assertInteger("tenthNotes", tenthNotes);
  return toSafeNumber("convertedNoteCount", (BigInt(fullNotes) * 10n + BigInt(tenthNotes) + 9n) / 10n);
}

function assertNoteInput(song: SongScale, note: NoteEvent): void {
  assertInteger("totalPower", song.totalPower);
  assertInteger("chartLevel", song.chartLevel, 1);
  assertInteger("convertedNoteCount", song.convertedNoteCount, 1); // also rules out dividing by zero
  if (note.weightTenths !== 1 && note.weightTenths !== 10) {
    throw new EngineInputError("weightTenths", `must be 1 or 10, got ${String(note.weightTenths)}`);
  }
  if (!Object.hasOwn(JUDGEMENT, note.judgement)) {
    throw new EngineInputError("judgement", `unknown judgement ${String(note.judgement)}`);
  }
  assertInteger("comboBefore", note.comboBefore);
  // Left out means "does not apply". An explicit null means "unknown" and is refused.
  if (note.gekisoComboBefore !== undefined) assertInteger("gekisoComboBefore", note.gekisoComboBefore);
  if (note.skillBonus !== undefined) assertInteger("skillBonus", note.skillBonus);
}

/** Throws EngineInputError on bad input, including a zero convertedNoteCount. */
export function noteScore(song: SongScale, note: NoteEvent): number {
  assertNoteInput(song, note);
  const B = 10_000n;
  const bp = (n: number) => BigInt(n);
  // level factor = 1 + 0.005 * (level - 5), in thousandths
  const level = 1_000n + 5n * BigInt(song.chartLevel - 5);
  const numerator =
    3n * BigInt(song.totalPower) * level * BigInt(note.weightTenths) *
    bp(JUDGEMENT[note.judgement]) *
    (B + bp(comboBonus(note.comboBefore))) *
    (B + bp(gekisoComboBonus(note.gekisoComboBefore ?? 0))) *
    (B + bp(note.skillBonus ?? 0)) *
    (note.inRush ? 11_000n : B);
  const denominator = 1_000n * 10n * B ** 5n * BigInt(song.convertedNoteCount);
  return toSafeNumber("noteScore", numerator / denominator);
}

/** Extra section points by placement, basis points. Index: [objective types - 1][place - 1]. */
export const GEKISO_RANK_BONUS = [
  [25_000, 19_000, 16_000, 10_000, 10_000],
  [33_300, 22_200, 11_100, 10_000, 10_000],
  [37_000, 29_000, 25_000, 17_000, 17_000],
] as const;

export function gekisoSectionTotal(sectionScore: number, typeCount: 1 | 2 | 3, place: 1 | 2 | 3 | 4 | 5): number {
  assertInteger("sectionScore", sectionScore);
  const rate = GEKISO_RANK_BONUS[typeCount - 1]?.[place - 1];
  if (rate === undefined) {
    throw new EngineInputError("placement", `no bonus for ${String(typeCount)} type(s), place ${String(place)}`);
  }
  const section = BigInt(sectionScore);
  return toSafeNumber("sectionTotal", section + (section * BigInt(rate)) / 10_000n);
}
