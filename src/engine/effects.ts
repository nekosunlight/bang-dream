// Central registry of the game's skill effectType codes.
//
// SUPPORTED   the engine can turn the effect into a number.
// UNSUPPORTED the meaning is known from the source, but nothing calculates it yet.
// A code missing from the registry is UNKNOWN.
// Neither of the last two is ever counted as zero: resolveEffect says why, requireEffect throws.
//
// Meanings were read on 2026-12-30 from skill descriptions in the Haneoka API (intl). They are
// SOURCED, not checked in game. To support a new code, add an entry with a `resolve` function.

export type SkillKind = "LIVE" | "GEKISO" | "LEADER" | "SNAPSHOT_LIVE" | "SNAPSHOT_GEKISO";

/** Same fields as the SkillEffect table. Null = never read; 0 = no condition or no limit. */
export interface RawSkillEffect {
  kind: SkillKind;
  effectType: number;
  effectValue: number;
  maxEffectValue: number | null;
  durationMs: number | null;
  conditionGroup: number | null;
  releaseConditionGroup: number | null;
  cumulativeConditionId: number | null;
  effectLimit: number | null;
  executeLimit: number | null;
  executeLimitResetGroup: number | null;
  targetIds: readonly number[];
}

export type Stat = "performance" | "technique" | "visual";

export type ResolvedEffect =
  /** Leader bonus. targetIds stay raw: they name bands, types or skill types in game data. */
  | { type: "STAT_BONUS"; stats: readonly Stat[]; basisPoints: number; targetIds: readonly number[] }
  | { type: "SCORE_BONUS"; basisPoints: number; durationMs: number; perfectOrBetterOnly: boolean };

export type EffectResolution =
  | { status: "SUPPORTED"; effectType: number; effect: ResolvedEffect }
  | { status: "UNSUPPORTED"; effectType: number; reason: string }
  | { status: "UNKNOWN"; effectType: number; reason: string };

export interface EffectDefinition {
  meaning: string;
  /** API resource the meaning was read from. */
  source: string;
  /** Skill kinds `resolve` is valid for. The same code can behave differently elsewhere. */
  kinds?: readonly SkillKind[];
  /** Returns a string when this particular effect cannot be handled. */
  resolve?: (effect: RawSkillEffect) => ResolvedEffect | string;
}

/** Judgement ids 41 and 46 = "PERFECT or better", per the description of LIVE skill 4. */
const PERFECT_OR_BETTER = [41, 46];

function statBonus(...stats: Stat[]) {
  return (effect: RawSkillEffect): ResolvedEffect | string =>
    effect.targetIds.length === 0
      ? "a leader effect without targetIds has not been seen, so who it applies to is unknown"
      : { type: "STAT_BONUS", stats, basisPoints: effect.effectValue, targetIds: effect.targetIds };
}

function scoreBonus(perfectOrBetterOnly: boolean) {
  return (effect: RawSkillEffect): ResolvedEffect | string => {
    if (effect.durationMs === null || effect.durationMs <= 0) return "duration is missing";
    const expected = perfectOrBetterOnly ? PERFECT_OR_BETTER : [];
    const matches =
      effect.targetIds.length === expected.length && expected.every((id) => effect.targetIds.includes(id));
    if (!matches) return `targetIds [${effect.targetIds.join(", ")}] have not been mapped for this code`;
    return { type: "SCORE_BONUS", basisPoints: effect.effectValue, durationMs: effect.durationMs, perfectOrBetterOnly };
  };
}

export const EFFECT_TYPES: ReadonlyMap<number, EffectDefinition> = new Map<number, EffectDefinition>([
  [1000, { meaning: "All three stats up for the targets", source: "leader-skills", kinds: ["LEADER"], resolve: statBonus("performance", "technique", "visual") }],
  [1001, { meaning: "Technique up for the targets", source: "leader-skills", kinds: ["LEADER"], resolve: statBonus("technique") }],
  [1002, { meaning: "Visual up for the targets", source: "leader-skills", kinds: ["LEADER"], resolve: statBonus("visual") }],
  [1003, { meaning: "Performance up for the targets", source: "leader-skills", kinds: ["LEADER"], resolve: statBonus("performance") }],
  [2000, { meaning: "Score up", source: "skills", kinds: ["LIVE"], resolve: scoreBonus(false) }],
  [2001, { meaning: "GEKISO: score up for every N JUST or combo, up to a cap", source: "gekisou-support-skills" }],
  [2004, { meaning: "Score up on the listed judgements", source: "skills", kinds: ["LIVE"], resolve: scoreBonus(true) }],
  [3001, { meaning: "Recovers LIFE", source: "support-skills" }],
  [3003, { meaning: "LIFE stops decreasing for a time", source: "support-skills" }],
  [3004, { meaning: "Reduces LIFE lost on BAD or lower", source: "gekisou-skills" }],
  [11001, { meaning: "LUCK: trigger gauge gain up", source: "gekisou-skills" }],
  [11005, { meaning: "LUCK: chance to guarantee a minimum draw", source: "gekisou-support-skills" }],
  [12000, { meaning: "COMBO: combo count gain up", source: "gekisou-skills" }],
  [12004, { meaning: "COMBO: a MISS (or BAD) does not reset the combo", source: "gekisou-support-skills" }],
  [12006, { meaning: "Turns GREAT (or GOOD) into PERFECT, up to a limit", source: "support-skills" }],
  [13000, { meaning: "JUST: count gain up", source: "gekisou-skills" }],
  [13002, { meaning: "JUST: extra count for every N JUST", source: "gekisou-skills" }],
  [13005, { meaning: "JUST: every N PERFECT turns the next one into JUST", source: "gekisou-support-skills" }],
  [15000, { meaning: "LIVE skill lasts longer", source: "support-skills" }],
]);

/** Conditions and limits the engine cannot evaluate yet. Any of them set or missing blocks support. */
const MUST_BE_ZERO = [
  "maxEffectValue",
  "conditionGroup",
  "releaseConditionGroup",
  "cumulativeConditionId",
  "effectLimit",
  "executeLimit",
  "executeLimitResetGroup",
] as const satisfies readonly (keyof RawSkillEffect)[];

export function resolveEffect(effect: RawSkillEffect): EffectResolution {
  const { effectType } = effect;
  const definition = EFFECT_TYPES.get(effectType);
  if (!definition) return { status: "UNKNOWN", effectType, reason: "code is not in the registry" };

  const unsupported = (reason: string): EffectResolution => ({ status: "UNSUPPORTED", effectType, reason });
  if (!definition.resolve) return unsupported(`"${definition.meaning}" is not calculated yet`);
  if (!definition.kinds?.includes(effect.kind)) return unsupported(`not mapped for ${effect.kind} skills`);
  if (!Number.isSafeInteger(effect.effectValue) || effect.effectValue < 0) {
    return unsupported(`effectValue ${String(effect.effectValue)} is not a non-negative integer`);
  }
  for (const field of MUST_BE_ZERO) {
    if (effect[field] === null || effect[field] === undefined) return unsupported(`${field} is unknown`);
    if (effect[field] !== 0) return unsupported(`${field} ${effect[field]} is not evaluated yet`);
  }
  const resolved = definition.resolve(effect);
  return typeof resolved === "string" ? unsupported(resolved) : { status: "SUPPORTED", effectType, effect: resolved };
}

export class UnusableEffectError extends Error {
  readonly effectType: number;
  readonly status: "UNSUPPORTED" | "UNKNOWN";

  constructor(resolution: Exclude<EffectResolution, { status: "SUPPORTED" }>) {
    super(`effectType ${resolution.effectType} is ${resolution.status}: ${resolution.reason}`);
    this.name = "UnusableEffectError";
    this.effectType = resolution.effectType;
    this.status = resolution.status;
  }
}

/** For calculations: returns the effect or throws, so a gap can never look like a zero bonus. */
export function requireEffect(effect: RawSkillEffect): ResolvedEffect {
  const resolution = resolveEffect(effect);
  if (resolution.status !== "SUPPORTED") throw new UnusableEffectError(resolution);
  return resolution.effect;
}
