// Reads Haneoka API records into GameData. Pure: downloading is in haneoka-client.ts.
//
// Shapes and id meanings were checked against the live API on 2026-12-31. A record that does not
// look as expected is refused with a reason; nothing is guessed and nothing is dropped quietly.
import type { SkillKind } from "../engine/effects.ts";
import type { PerStat } from "../engine/team-power.ts";
import type { CategoryName, GameBand, GameCharacter, GameChart, GameEffect, GameLevelRate, GameMember, GameSkill, GameSnapshot, GameSong, GekisoType } from "./game-data.ts";
import { SKILL_KIND_OF } from "./game-data.ts";

type Json = Record<string, unknown>;

export interface Parsed<T> {
  items: T[];
  /** One line per refused record. */
  problems: string[];
}

const GEKISO_TYPE: Record<number, GekisoType> = { 1: "COMBO", 2: "LUCK", 3: "JUST" };

function object(value: unknown, path: string): Json {
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new Error(`${path} is missing`);
  return value as Json;
}
function integer(value: unknown, path: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) throw new Error(`${path} is not a whole number`);
  return value;
}
const id = (value: unknown, path: string): number => { const number = integer(value, path); if (number === 0) throw new Error(`${path} is not set`); return number; };
const list = (value: unknown, path: string): unknown[] => { if (!Array.isArray(value)) throw new Error(`${path} is not a list`); return value; };
const integers = (value: unknown, path: string): number[] => list(value, path).map((item) => integer(item, path));
const optionalInteger = (value: unknown): number | null => (typeof value === "number" && Number.isSafeInteger(value) ? value : null);

/** Text comes as [Japanese, English, ...]; blank means not translated. */
function localized(value: unknown, path: string): string {
  const texts = list(value, path);
  const text = [texts[1], texts[0]].find((item) => typeof item === "string" && item.trim() !== "");
  if (typeof text !== "string") throw new Error(`${path} has no text`);
  return text.trim();
}
const optionalText = (value: unknown): string | null => { try { return localized(value, "text"); } catch { return null; } };

function stats(value: unknown): PerStat {
  const stat = object(value, "stat");
  return { performance: integer(stat.performance, "stat.performance"), technique: integer(stat.technique, "stat.technique"), visual: integer(stat.visual, "stat.visual") };
}
function known(value: unknown, options: readonly number[], what: string): number {
  const number = integer(value, what);
  if (!options.includes(number)) throw new Error(`${what} ${number} is not known`);
  return number;
}
function releaseTime(value: unknown): number | null {
  const times = Array.isArray(value) ? value.filter((time): time is number => typeof time === "number") : [];
  return times.length > 0 ? Math.min(...times) : null;
}

/** Collections come as { [id]: record }, where the id inside must agree. Views come as a plain list. */
export type Records = Json | readonly unknown[];

function read<T>(records: Records, idField: string, convert: (item: Json, gameId: number) => T): Parsed<T> {
  const items: T[] = [];
  const problems: string[] = [];
  const seen = new Set<number>();
  for (const [key, value] of Object.entries(records)) {
    try {
      const item = object(value, "record");
      const gameId = id(item[idField], idField);
      if (seen.has(gameId)) throw new Error(`id ${gameId} appears twice`);
      seen.add(gameId);
      if (!Array.isArray(records) && String(gameId) !== key) throw new Error(`${idField} is ${gameId}`);
      items.push(convert(item, gameId));
    } catch (error) {
      problems.push(`Record ${key}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  return { items, problems };
}

export const parseBands = (records: Records): Parsed<GameBand> => read(records, "bandId", (item, gameId) => ({ gameId, name: localized(item.bandName, "bandName") }));

export const parseCharacters = (records: Records): Parsed<GameCharacter> =>
  read(records, "characterId", (item, gameId) => ({ gameId, name: localized(item.characterName, "characterName"), bandId: id(item.bandId, "bandId") }));

function effect(value: unknown, kind: SkillKind): GameEffect {
  const item = object(value, "effect");
  // Leader Skill rows do not have the duration, cap and release columns at all, so there is no such limit.
  const column = (field: string) => (field in item ? optionalInteger(item[field]) : kind === "LEADER" ? 0 : null);
  const seconds = item.activationTimeSecond;
  // The source leaves targetIds out when a skill has no targets.
  const targets = item.targetIds ?? (item.raw === undefined ? undefined : object(item.raw, "effect.raw")._skillTargetIDs);
  return {
    level: id(item.level, "effect.level"), effectType: id(item.effectType, "effectType"), effectValue: integer(item.effectValue, "effectValue"),
    durationMs: typeof seconds === "number" ? Math.round(seconds * 1000) : null,
    maxEffectValue: column("maxEffectValue"), effectLimit: column("effectLimitCount"), releaseConditionGroup: column("releaseConditionGroup"),
    conditionGroup: optionalInteger(item.conditionGroup), cumulativeConditionId: optionalInteger(item.cumulativeConditionId),
    executeLimit: optionalInteger(item.executeLimitCount), executeLimitResetGroup: optionalInteger(item.executeLimitResetConditionGroup),
    triggerType: optionalInteger(item.triggerType), triggerConditionGroup: optionalInteger(item.triggerConditionGroup),
    targetIds: targets === undefined ? [] : integers(targets, "targetIds"),
  };
}

const SKILL_ID_FIELD: Record<SkillKind, string> = { LIVE: "liveSkillId", LEADER: "leaderSkillId", GEKISO: "gekisouSkillId", SNAPSHOT_LIVE: "supportSkillId", SNAPSHOT_GEKISO: "gekisouSupportSkillId" };

export const parseSkills = (records: Records, kind: SkillKind): Parsed<GameSkill> =>
  read(records, SKILL_ID_FIELD[kind], (item, gameId) => {
    const effects = list(item.effects, "effects").map((value) => effect(value, kind));
    if (effects.length === 0) throw new Error("has no effects");
    const mission = item.gekisouMissionType;
    return {
      kind, gameId, name: localized(item.skillName, "skillName"), description: optionalText(item.description),
      gekisoType: mission === undefined ? null : GEKISO_TYPE[known(mission, [1, 2, 3], "GEKISO type")]!,
      categories: item.categories === undefined ? [] : integers(item.categories, "categories"), effects,
    };
  });

/** 1 Ruby, 2 Azure, 3 Jade, 4 Amber, 5 Violet. */
const ATTRIBUTE_IDS = [1, 2, 3, 4, 5];
/** 2 R, 3 SR, 4 SSR, 20 BD. */
const MEMBER_RARITY_IDS = [2, 3, 4, 20];

export const parseMembers = (records: Records): Parsed<GameMember> =>
  read(records, "cardId", (item, gameId) => ({
    gameId, characterId: id(item.characterId, "characterId"), characterName: localized(item.cardName, "cardName"), name: localized(item.prefix, "prefix"),
    rarity: known(item.rarity, MEMBER_RARITY_IDS, "Rarity"), attribute: known(item.cardType, ATTRIBUTE_IDS, "Type"), max: stats(item.stat),
    levelGroup: id(item.memberCardLevelGroup, "memberCardLevelGroup"), tagIds: integers(item.bestMusicTagIds, "bestMusicTagIds"),
    liveSkillId: id(item.liveSkillId, "liveSkillId"), gekisoSkillId: id(item.gekisouSkillId, "gekisouSkillId"), leaderSkillId: id(item.leaderSkillId, "leaderSkillId"),
    releasedAt: releaseTime(item.releasedAt),
  }));

export const parseSnapshots = (records: Records): Parsed<GameSnapshot> =>
  read(records, "supportCardId", (item, gameId) => {
    const resolved = object(item.resolvedSkills, "resolvedSkills");
    const links = (value: unknown, kind: "SNAPSHOT_LIVE" | "SNAPSHOT_GEKISO", field: string) =>
      list(value ?? [], field).map((skill) => { const entry = object(skill, field); return { kind, gameId: id(entry.id ?? entry[field], `${field} id`) }; });
    return {
      gameId, name: localized(item.prefix, "prefix"), rarity: id(item.rarity, "rarity"), attribute: known(item.cardType, ATTRIBUTE_IDS, "Type"), max: stats(item.stat),
      levelGroup: id(item.supportCardLevelGroup, "supportCardLevelGroup"), characterIds: [...new Set(integers(item.characterIds, "characterIds"))],
      skills: [...links(resolved.support, "SNAPSHOT_LIVE", "supportSkillId"), ...links(resolved.gekisouSupport, "SNAPSHOT_GEKISO", "gekisouSupportSkillId")],
      releasedAt: releaseTime(item.releasedAt),
    };
  });

/** Slide ticks and traces are worth a tenth. Together with the note count they gave the game's
 *  converted note count exactly on all four charts of song 100014. */
function chart(value: unknown): GameChart {
  const item = object(value, "chart");
  const quality = (item.difficultyEstimate as Json | undefined)?.quality as Json | undefined;
  const ticks = optionalInteger(quality?.generatedScoreTicks);
  const traces = optionalInteger(quality?.traceCheckCount);
  const noteCount = id(item.noteCount, "noteCount");
  const complete = quality?.canonicalJudgedCount === noteCount && ticks !== null && traces !== null && ticks + traces <= noteCount;
  return { difficulty: known(item.difficulty, [0, 1, 2, 3], "Difficulty"), level: id(item.playLevel, "playLevel"), noteCount, tenthNotes: complete ? ticks + traces : null };
}

export const parseSongs = (records: Records): Parsed<GameSong> =>
  read(records, "musicId", (item, gameId) => {
    const charts = list(item.difficulty, "difficulty").map(chart);
    if (new Set(charts.map((one) => one.difficulty)).size !== charts.length) throw new Error("has two charts of one difficulty");
    return {
      gameId, title: localized(item.musicTitle, "musicTitle"), artist: optionalText(item.bandName), bandId: optionalInteger(item.bandId) || null,
      attribute: known(item.musicType, ATTRIBUTE_IDS, "Type"), tagIds: integers(object(item.raw, "raw")._bestMusicTagIDs, "bestMusicTagIds"),
      lengthMs: optionalInteger((item.musicSound as Json | undefined)?.durationMs) || null, releasedAt: releaseTime(item.publishedAt), charts,
      sections: list(object(item.gekisou, "gekisou").missionTypes, "missionTypes").map((type) => GEKISO_TYPE[known(type, [1, 2, 3], "GEKISO type")]!),
    };
  });

export function parseLevels(records: Records): Parsed<GameLevelRate> {
  const { items, problems } = read(records, "levelId", (item): GameLevelRate => {
    const rate = integer(item.performanceRate, "performanceRate");
    if (item.technicRate !== rate || item.visualRate !== rate) throw new Error("has a different rate per stat, which is not supported");
    if (rate > 10_000) throw new Error(`rate ${rate} is above 100%`);
    return { group: id(item.group, "group"), level: id(item.level, "level"), rate };
  });
  const groups = new Map<number, Set<number>>();
  for (const { group, level } of items) {
    const levels = groups.get(group) ?? groups.set(group, new Set()).get(group)!;
    if (levels.has(level)) problems.push(`Group ${group} has level ${level} twice`);
    levels.add(level);
  }
  for (const [group, levels] of groups) if (Math.max(...levels) !== levels.size) problems.push(`Group ${group} has a gap in its levels`);
  return { items, problems };
}

export function parseCategory(name: CategoryName, records: Records) {
  const kind = SKILL_KIND_OF[name];
  if (kind) return parseSkills(records, kind);
  switch (name) {
    case "bands": return parseBands(records);
    case "characters": return parseCharacters(records);
    case "members": return parseMembers(records);
    case "snapshots": return parseSnapshots(records);
    case "songs": return parseSongs(records);
    default: return parseLevels(records);
  }
}
