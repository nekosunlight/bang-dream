// Converts Haneoka API records into workspace records. Pure: fetching is in haneoka-client.ts.
//
// Record shapes and id meanings were read from the live API on 2026-12-30/31. A record that does
// not look as expected is skipped with a reason. A skill that cannot be read is kept by name and
// left out of calculations. Nothing is guessed.
import { resolveEffect, type RawSkillEffect, type SkillKind } from "../engine/effects.ts";
import type { PerStat } from "../engine/team-power.ts";
import type { CatalogImport } from "./catalog.ts";
import type { Region } from "./team-validation.ts";
import { LEVEL_CAP, type Attribute, type CardRecord, type ChartRecord, type Difficulty, type LeaderSkillEffect, type LiveSkill, type Rarity, type SnapshotRecord, type SongRecord } from "./workspace.ts";

/** Checked against card pages: 69 Amber, 56 Ruby, 84 Azure, 31 Jade; song 100014 Jade. 5 is the one left. */
const TYPE_BY_ID: Record<number, Attribute> = { 1: "Ruby", 2: "Azure", 3: "Jade", 4: "Amber", 5: "Violet" };
/** Checked against card pages 31 (SR) and 69 (SSR), and against the length of each level table below. */
const RARITY_BY_ID: Record<number, Rarity> = { 2: "R", 3: "SR", 4: "SSR", 5: "BD" };
/** Leader Skill target ids: 3-7 are bands 1-5, 8-12 are Types 1-5. Names are compared as well. */
const BAND_TARGET = 2;
const TYPE_TARGET = 7;

const DIFFICULTY: Record<number, Difficulty> = { 0: "Easy", 1: "Normal", 2: "Hard", 3: "Expert" };

export interface HaneokaData {
  characters: unknown[];
  bands: unknown[];
  cards: unknown[];
  supportCards: unknown[];
  songs: unknown[];
  memberLevels: unknown[];
  supportLevels: unknown[];
}

type Json = Record<string, unknown>;

function object(value: unknown, path: string): Json {
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new Error(`${path} is missing`);
  return value as Json;
}
function integer(value: unknown, path: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) throw new Error(`${path} is not a whole number`);
  return value;
}
const list = (value: unknown, path: string): unknown[] => { if (!Array.isArray(value)) throw new Error(`${path} is not a list`); return value; };
const optionalInteger = (value: unknown): number | null => (typeof value === "number" && Number.isSafeInteger(value) ? value : null);

/** Text comes as [Japanese, English, ...]. English first, Japanese when it is blank. */
function localized(value: unknown, path: string): string {
  const texts = list(value, path);
  const text = [texts[1], texts[0]].find((item) => typeof item === "string" && item.trim() !== "");
  if (typeof text !== "string") throw new Error(`${path} has no text`);
  return text.trim();
}

const stats = (value: unknown): PerStat => {
  const stat = object(value, "stat");
  return { performance: integer(stat.performance, "stat.performance"), technique: integer(stat.technique, "stat.technique"), visual: integer(stat.visual, "stat.visual") };
};

const known = <T>(table: Record<number, T>, id: number, what: string): T => {
  const value = table[id];
  if (value === undefined) throw new Error(`${what} ${id} is not known`);
  return value;
};

const tagNames = (ids: unknown): string[] => (Array.isArray(ids) ? ids.map((id) => `Tag ${integer(id, "tag")}`) : []);

function releaseNote(value: unknown, now: number): string {
  const times = Array.isArray(value) ? value.filter((time): time is number => typeof time === "number") : [];
  if (times.length === 0) return "Release date unknown.";
  const first = Math.min(...times);
  return first > now ? `Not released until ${new Date(first).toISOString().slice(0, 10)}.` : "";
}

/** Rows of { group, level, *Rate } into one list per group. */
function levelTables(rows: readonly unknown[], what: string): Record<string, number[]> {
  const tables: Record<string, number[]> = {};
  for (const item of rows) {
    const row = object(item, what);
    const rate = integer(row.performanceRate, `${what} rate`);
    if (row.technicRate !== rate || row.visualRate !== rate) throw new Error(`${what} has different rates per stat, which is not supported`);
    (tables[integer(row.group, `${what} group`)] ??= [])[integer(row.level, `${what} level`) - 1] = rate;
  }
  for (const [group, rates] of Object.entries(tables)) {
    if (rates.length === 0 || Array.from(rates).some((rate) => rate === undefined)) throw new Error(`${what} group ${group} has a missing level`);
  }
  return tables;
}

function rawEffect(value: unknown, kind: SkillKind): { level: number; effect: RawSkillEffect } {
  const item = object(value, "effect");
  const raw = object(item.raw, "effect.raw");
  // Leader Skill rows do not have the duration, cap and release columns at all, so there is no such limit.
  const column = (field: string) => (field in item ? optionalInteger(item[field]) : kind === "LEADER" ? 0 : null);
  const seconds = item.activationTimeSecond;
  return {
    level: integer(item.level, "effect.level"),
    effect: {
      kind, effectType: integer(item.effectType, "effectType"), effectValue: integer(item.effectValue, "effectValue"),
      durationMs: typeof seconds === "number" ? Math.round(seconds * 1000) : null,
      maxEffectValue: column("maxEffectValue"), effectLimit: column("effectLimitCount"), releaseConditionGroup: column("releaseConditionGroup"),
      conditionGroup: optionalInteger(item.conditionGroup), cumulativeConditionId: optionalInteger(item.cumulativeConditionId),
      executeLimit: optionalInteger(item.executeLimitCount), executeLimitResetGroup: optionalInteger(item.executeLimitResetConditionGroup),
      targetIds: list(item.targetIds ?? raw._skillTargetIDs, "targetIds").map((id) => integer(id, "targetId")),
    },
  };
}

const effectsByLevel = (skill: Json, kind: SkillKind) => {
  const effects = list(skill.effects, "effects").map((effect) => rawEffect(effect, kind));
  return [1, 2, 3, 4, 5].map((level) => effects.filter((item) => item.level === level).map((item) => item.effect));
};

function liveLevels(skill: Json): (LiveSkill | null)[] {
  return effectsByLevel(skill, "LIVE").map((effects) => {
    const [first] = effects;
    if (effects.length !== 1 || !first) return null;
    const resolution = resolveEffect(first);
    if (resolution.status !== "SUPPORTED" || resolution.effect.type !== "SCORE_BONUS") return null;
    const { basisPoints, durationMs, perfectOrBetterOnly } = resolution.effect;
    return { effectType: perfectOrBetterOnly ? 2004 : 2000, basisPoints, durationMs };
  });
}

function leaderTargets(ids: readonly number[], name: string, bands: ReadonlyMap<number, string>): LeaderSkillEffect["target"][] | string {
  const read = ids.map((id): LeaderSkillEffect["target"] | null => {
    const band = bands.get(id - BAND_TARGET);
    if (id > BAND_TARGET && id <= TYPE_TARGET && band && name.includes(band)) return { kind: "BAND", value: band };
    const type = TYPE_BY_ID[id - TYPE_TARGET];
    if (type && (name.includes(type) || ids.length > 1)) return { kind: "ATTRIBUTE", value: type };
    // Skill-type targets have ids that were not mapped one by one; the skill's own name says which it is.
    const skillType = id > TYPE_TARGET + 5 && ids.length === 1 ? /\b(COMBO|JUST|LUCK)\b/.exec(name)?.[1] : undefined;
    return skillType ? { kind: "SKILL_TYPE", value: skillType } : null;
  });
  const targets = read.filter((target) => target !== null);
  if (targets.length !== ids.length) return `target ${ids.join(", ")} is not known`;
  // A member has one band and one Type, so a list of one kind can be split. A mixed list could count twice.
  if (new Set(targets.map((target) => target.kind)).size > 1) return "mixed targets are not supported";
  return targets;
}

function leaderLevels(skill: Json, name: string, bands: ReadonlyMap<number, string>): { levels: LeaderSkillEffect[][]; unsupported: string[] } {
  const unsupported = new Set<string>();
  const levels = effectsByLevel(skill, "LEADER").map((effects) => effects.flatMap((raw): LeaderSkillEffect[] => {
    const resolution = resolveEffect(raw);
    if (resolution.status !== "SUPPORTED") { unsupported.add(`effect ${resolution.effectType}: ${resolution.reason}`); return []; }
    const { effect } = resolution;
    if (effect.type !== "STAT_BONUS") { unsupported.add(`effect ${raw.effectType} is not a stat bonus`); return []; }
    const targets = leaderTargets(effect.targetIds, name, bands);
    if (typeof targets === "string") { unsupported.add(targets); return []; }
    return targets.map((target) => ({ stats: effect.stats.length === 3 ? "all" : effect.stats[0]!, basisPoints: effect.basisPoints, target }));
  }));
  return { levels, unsupported: [...unsupported] };
}

function gekisoType(skill: Json): string[] {
  const type = /combo|just|luck/i.exec(String(skill.gekisouMissionTypeName ?? ""))?.[0];
  return type ? [type.toUpperCase()] : [];
}

/** Slide ticks and traces are worth a tenth. Together with the note count they gave the game's
 *  converted note count exactly on all four charts of song 100014. */
function chart(value: unknown): ChartRecord {
  const item = object(value, "chart");
  const quality = (item.difficultyEstimate as Json | undefined)?.quality as Json | undefined;
  const ticks = optionalInteger(quality?.generatedScoreTicks);
  const traces = optionalInteger(quality?.traceCheckCount);
  const noteCount = integer(item.noteCount, "noteCount");
  const complete = quality?.canonicalJudgedCount === noteCount && ticks !== null && traces !== null && ticks + traces <= noteCount;
  return { difficulty: known(DIFFICULTY, integer(item.difficulty, "difficulty"), "Difficulty"), level: integer(item.playLevel, "playLevel"), noteCount: noteCount || null, tenthNotes: complete ? ticks + traces : null };
}

export function convertHaneoka(region: Region, data: HaneokaData, now: number): CatalogImport {
  const skipped: string[] = [];
  const each = <T>(what: string, items: readonly unknown[], idField: string, convert: (item: Json) => T): T[] =>
    items.flatMap((value) => {
      const id = (value as Json | null)?.[idField];
      try {
        return [convert(object(value, what))];
      } catch (error) {
        skipped.push(`${what} ${String(id)}: ${error instanceof Error ? error.message : String(error)}`);
        return [];
      }
    });

  const levelRates = { member: levelTables(data.memberLevels, "Member level"), snapshot: levelTables(data.supportLevels, "Snapshot level") };
  const bands = new Map(each("Band", data.bands, "bandId", (item) => [integer(item.bandId, "bandId"), localized(item.bandName, "bandName")] as const));
  const bandOf = new Map(each("Character", data.characters, "characterId", (item) => [integer(item.characterId, "characterId"), integer(item.bandId, "bandId")] as const));

  const cards = each("Card", data.cards, "cardId", (item): CardRecord => {
    const gameId = integer(item.cardId, "cardId");
    const characterId = integer(item.characterId, "characterId");
    const band = bands.get(bandOf.get(characterId) ?? -1);
    if (!band) throw new Error(`band of character ${characterId} is not known`);
    const rarity = known(RARITY_BY_ID, integer(item.rarity, "rarity"), "Rarity");
    const levelGroup = integer(item.memberCardLevelGroup, "memberCardLevelGroup");
    const levels = levelRates.member[levelGroup]?.length;
    if (levels !== LEVEL_CAP[rarity]) throw new Error(`level table has ${levels ?? "no"} levels, expected ${LEVEL_CAP[rarity]} for ${rarity}`);
    const skills = object(item.resolvedSkills, "resolvedSkills");
    const live = object(skills.live, "LIVE skill");
    const leader = object(skills.leader, "Leader Skill");
    const leaderName = localized(leader.skillName, "Leader Skill name");
    const { levels: leaderSkills, unsupported } = leaderLevels(leader, leaderName, bands);
    return {
      id: `haneoka-${region}-card-${gameId}`, region, character: localized(item.cardName, "cardName"), name: localized(item.prefix, "prefix"), band,
      attribute: known(TYPE_BY_ID, integer(item.cardType, "cardType"), "Type"), rarity, owned: false,
      level: 1, training: 1, awakening: 1, liveSkillLevel: 1, base: { performance: null, technique: null, visual: null },
      tags: tagNames(item.bestMusicTagIds), skillTypes: skills.gekisou ? gekisoType(object(skills.gekisou, "GEKISO skill")) : [],
      liveSkill: null, leaderSkill: [], note: releaseNote(item.releasedAt, now),
      catalog: { gameId, characterId, max: stats(item.stat), levelGroup, liveName: localized(live.skillName, "LIVE skill name"), leaderName, live: liveLevels(live), leader: leaderSkills, leaderUnsupported: unsupported },
    };
  });

  const snapshots = each("Snapshot", data.supportCards, "supportCardId", (item): SnapshotRecord => {
    const gameId = integer(item.supportCardId, "supportCardId");
    const levelGroup = integer(item.supportCardLevelGroup, "supportCardLevelGroup");
    if (!levelRates.snapshot[levelGroup]) throw new Error(`level table ${levelGroup} is missing`);
    return {
      id: `haneoka-${region}-snapshot-${gameId}`, region, name: localized(item.prefix, "prefix"), attribute: known(TYPE_BY_ID, integer(item.cardType, "cardType"), "Type"),
      owned: false, level: 1, limitBreak: 1, percent: { performance: null, technique: null, visual: null }, note: releaseNote(item.releasedAt, now),
      catalog: { gameId, max: stats(item.stat), levelGroup },
    };
  });

  const songs = each("Song", data.songs, "musicId", (item): SongRecord => {
    const gameId = integer(item.musicId, "musicId");
    const raw = object(item.raw, "raw");
    return {
      id: `haneoka-${region}-song-${gameId}`, gameId, region, title: localized(item.musicTitle, "musicTitle"),
      band: bands.get(optionalInteger(item.bandId) ?? -1) ?? "", attribute: known(TYPE_BY_ID, integer(item.musicType, "musicType"), "Type"), tags: tagNames(raw._bestMusicTagIDs),
      lengthMs: optionalInteger((item.musicSound as Json | undefined)?.durationMs) || null, skillTimesMs: [],
      charts: list(item.difficulty, "difficulty").map(chart), note: releaseNote(item.publishedAt, now),
    };
  });
  return { region, cards, snapshots, songs, levelRates, skipped };
}
