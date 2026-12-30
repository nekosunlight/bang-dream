// Turns stored game data into the cards, Snapshots and songs the pages work with.
import { resolveEffect } from "../engine/effects.ts";
import type { CatalogImport } from "./catalog.ts";
import type { GameData, GameSkill } from "./game-data.ts";
import type { Region } from "./team-validation.ts";
import { BANDS, DIFFICULTIES, type Attribute, type CardRecord, type LeaderSkillEffect, type LiveSkill, type Rarity, type SnapshotRecord, type SongRecord } from "./workspace.ts";

/** Checked against card pages (69 Amber, 56 Ruby, 84 Azure, 31 Jade) and Leader Skill names (Violet). */
const TYPE_BY_ID: Record<number, Attribute> = { 1: "Ruby", 2: "Azure", 3: "Jade", 4: "Amber", 5: "Violet" };
/** Checked against card pages and against the length of each level curve. */
const RARITY_BY_ID: Record<number, Rarity> = { 2: "R", 3: "SR", 4: "SSR", 20: "BD" };
/** First tag in every LIVE skill description: [Simple], [Life] or [HIT]. */
const LIVE_CATEGORY: Record<number, string> = { 1: "SIMPLE", 2: "LIFE", 3: "HIT" };
/** Read from the names of the Leader Skills that use each id. 3-7 are bands 1-5, 8-12 are Types 1-5. */
const SKILL_TYPE_TARGET: Record<number, string> = { 48: "SIMPLE", 49: "LIFE", 50: "HIT", 51: "LUCK", 52: "COMBO", 53: "JUST" };

const LEVELS = [1, 2, 3, 4, 5];
const atLevel = (skill: GameSkill, level: number) => skill.effects.filter((effect) => effect.level === level).map((effect) => ({ ...effect, kind: skill.kind }));

function liveLevels(skill: GameSkill): (LiveSkill | null)[] {
  return LEVELS.map((level) => {
    const effects = atLevel(skill, level);
    if (effects.length !== 1) return null;
    const resolution = resolveEffect(effects[0]!);
    if (resolution.status !== "SUPPORTED" || resolution.effect.type !== "SCORE_BONUS") return null;
    const { basisPoints, durationMs, perfectOrBetterOnly } = resolution.effect;
    return { effectType: perfectOrBetterOnly ? 2004 : 2000, basisPoints, durationMs };
  });
}

function leaderTarget(id: number): LeaderSkillEffect["target"] | null {
  const band = BANDS[id - 3];
  if (band) return { kind: "BAND", value: band };
  const type = TYPE_BY_ID[id - 7];
  if (type) return { kind: "ATTRIBUTE", value: type };
  const skillType = SKILL_TYPE_TARGET[id];
  return skillType ? { kind: "SKILL_TYPE", value: skillType } : null;
}

function leaderLevels(skill: GameSkill): { levels: LeaderSkillEffect[][]; unsupported: string[] } {
  const unsupported = new Set<string>();
  const levels = LEVELS.map((level) => atLevel(skill, level).flatMap((raw): LeaderSkillEffect[] => {
    const resolution = resolveEffect(raw);
    if (resolution.status !== "SUPPORTED") { unsupported.add(`effect ${resolution.effectType}: ${resolution.reason}`); return []; }
    const { effect } = resolution;
    if (effect.type !== "STAT_BONUS") { unsupported.add(`effect ${raw.effectType} is not a stat bonus`); return []; }
    const targets = effect.targetIds.map(leaderTarget);
    // A member has one band and one Type, so a list of one kind can be split. A mixed list could count twice.
    if (targets.some((target) => target === null) || new Set(targets.map((target) => target?.kind)).size > 1) {
      unsupported.add(`target ${effect.targetIds.join(", ")} is not supported`);
      return [];
    }
    return targets.map((target) => ({ stats: effect.stats.length === 3 ? "all" : effect.stats[0]!, basisPoints: effect.basisPoints, target: target! }));
  }));
  return { levels, unsupported: [...unsupported] };
}

function curves(rows: GameData["memberLevels"]): Record<string, number[]> {
  const result: Record<string, number[]> = {};
  for (const { group, level, rate } of rows) (result[group] ??= [])[level - 1] = rate;
  return result;
}

const UNKNOWN = { performance: null, technique: null, visual: null };

function releaseNote(releasedAt: number | null, now: number): string {
  if (releasedAt === null) return "Release date unknown.";
  return releasedAt > now ? `Not released until ${new Date(releasedAt).toISOString().slice(0, 10)}.` : "";
}

export function toCatalog(region: Region, data: GameData, now: number): CatalogImport {
  const skills = new Map(data.skills.map((skill) => [`${skill.kind}:${skill.gameId}`, skill]));
  const skill = (kind: GameSkill["kind"], gameId: number) => skills.get(`${kind}:${gameId}`)!; // the importer checked the link
  const bandOf = new Map(data.characters.map((character) => [character.gameId, character.bandId]));
  const bandName = (id: number | null | undefined) => (id ? BANDS[id - 1] ?? data.bands.find((band) => band.gameId === id)?.name ?? "" : "");
  const tags = (ids: number[]) => ids.map((id) => `Tag ${id}`);

  const cards = data.members.map((member): CardRecord => {
    const live = skill("LIVE", member.liveSkillId);
    const leader = skill("LEADER", member.leaderSkillId);
    const { levels, unsupported } = leaderLevels(leader);
    return {
      id: `haneoka-${region}-card-${member.gameId}`, region, character: member.characterName, name: member.name, band: bandName(bandOf.get(member.characterId)),
      attribute: TYPE_BY_ID[member.attribute]!, rarity: RARITY_BY_ID[member.rarity]!, owned: false, level: 1, training: 1, awakening: 1, liveSkillLevel: 1, base: UNKNOWN,
      tags: tags(member.tagIds), skillTypes: [...live.categories.flatMap((id) => LIVE_CATEGORY[id] ?? []), ...[skill("GEKISO", member.gekisoSkillId).gekisoType].filter((type) => type !== null)],
      liveSkill: null, leaderSkill: [], note: releaseNote(member.releasedAt, now),
      catalog: { gameId: member.gameId, characterId: member.characterId, max: member.max, levelGroup: member.levelGroup, liveName: live.name, leaderName: leader.name, live: liveLevels(live), leader: levels, leaderUnsupported: unsupported },
    };
  });
  const snapshots = data.snapshots.map((snapshot): SnapshotRecord => ({
    id: `haneoka-${region}-snapshot-${snapshot.gameId}`, region, name: snapshot.name, attribute: TYPE_BY_ID[snapshot.attribute]!, owned: false, level: 1, limitBreak: 1,
    percent: UNKNOWN, note: releaseNote(snapshot.releasedAt, now), catalog: { gameId: snapshot.gameId, max: snapshot.max, levelGroup: snapshot.levelGroup },
  }));
  const songs = data.songs.map((song): SongRecord => ({
    id: `haneoka-${region}-song-${song.gameId}`, gameId: song.gameId, region, title: song.title, band: bandName(song.bandId), attribute: TYPE_BY_ID[song.attribute]!, tags: tags(song.tagIds),
    lengthMs: song.lengthMs, skillTimesMs: [], charts: song.charts.map((chart) => ({ difficulty: DIFFICULTIES[chart.difficulty]!, level: chart.level, noteCount: chart.noteCount, tenthNotes: chart.tenthNotes })),
    note: releaseNote(song.releasedAt, now),
  }));
  return { region, cards, snapshots, songs, levelRates: { member: curves(data.memberLevels), snapshot: curves(data.snapshotLevels) } };
}

/** Records the views could not show if they were stored. Checked before anything is saved. */
export function linkProblems(data: GameData): { members: Map<number, string>; snapshots: Map<number, string>; characters: Map<number, string>; songs: Map<number, string> } {
  const skills = new Set(data.skills.map((skill) => `${skill.kind}:${skill.gameId}`));
  const bands = new Set(data.bands.map((band) => band.gameId));
  const characters = new Map<number, string>();
  for (const character of data.characters) if (!bands.has(character.bandId)) characters.set(character.gameId, `band ${character.bandId} is not known`);
  const people = new Set(data.characters.filter((one) => !characters.has(one.gameId)).map((one) => one.gameId));
  const lengths = (rows: GameData["memberLevels"]) => { const count = new Map<number, number>(); for (const { group } of rows) count.set(group, (count.get(group) ?? 0) + 1); return count; };
  const memberCurves = lengths(data.memberLevels);
  const snapshotCurves = lengths(data.snapshotLevels);
  const caps: Record<number, number> = { 2: 70, 3: 80, 4: 90, 20: 90 };

  const members = new Map<number, string>();
  for (const member of data.members) {
    const missing = ([["LIVE", member.liveSkillId], ["GEKISO", member.gekisoSkillId], ["LEADER", member.leaderSkillId]] as const).find(([kind, id]) => !skills.has(`${kind}:${id}`));
    if (!people.has(member.characterId)) members.set(member.gameId, `character ${member.characterId} is not known`);
    else if (missing) members.set(member.gameId, `${missing[0]} skill ${missing[1]} is not known`);
    else if (memberCurves.get(member.levelGroup) !== caps[member.rarity]) members.set(member.gameId, `level curve ${member.levelGroup} has ${memberCurves.get(member.levelGroup) ?? 0} levels, expected ${caps[member.rarity]}`);
  }
  const snapshots = new Map<number, string>();
  for (const snapshot of data.snapshots) {
    const missing = snapshot.skills.find((link) => !skills.has(`${link.kind}:${link.gameId}`));
    const stranger = snapshot.characterIds.find((id) => !people.has(id));
    if (missing) snapshots.set(snapshot.gameId, `${missing.kind} skill ${missing.gameId} is not known`);
    else if (stranger !== undefined) snapshots.set(snapshot.gameId, `character ${stranger} is not known`);
    else if (!snapshotCurves.has(snapshot.levelGroup)) snapshots.set(snapshot.gameId, `level curve ${snapshot.levelGroup} is missing`);
  }
  const songs = new Map<number, string>();
  for (const song of data.songs) if (song.bandId !== null && !bands.has(song.bandId)) songs.set(song.gameId, `band ${song.bandId} is not known`);
  return { members, snapshots, characters, songs };
}
