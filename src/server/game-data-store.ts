// Reads and writes GameData in the database. Only game tables are written here; the player's
// tables (UserCollection, UserMemberCard, SavedTeam, ...) are never touched.
import type { Prisma, PrismaClient } from "@prisma/client";
import { createHash } from "node:crypto";
import { convertedNoteCount } from "../engine/score.ts";
import type { SkillKind } from "../engine/effects.ts";
import type { CategoryName, GameBand, GameCharacter, GameData, GameLevelRate, GameMember, GameSkill, GameSnapshot, GameSong } from "../services/game-data.ts";
import { SKILL_KIND_OF } from "../services/game-data.ts";
import type { Region } from "../services/team-validation.ts";
import { DIFFICULTIES } from "../services/workspace.ts";

type Tx = Prisma.TransactionClient;
type Items = { [K in CategoryName]?: unknown[] };

const CHUNK = 200;
const fingerprint = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const inChunks = async <T>(rows: T[], write: (rows: T[]) => Promise<unknown>) => { for (let i = 0; i < rows.length; i += CHUNK) await write(rows.slice(i, i + CHUNK)); };
const date = (ms: number | null) => (ms === null ? null : new Date(ms));

/** Puts validated items under the names GameData uses. */
export function gather(base: GameData, items: Items): GameData {
  const skills = Object.entries(SKILL_KIND_OF).flatMap(([name, kind]) => (items[name as CategoryName] as GameSkill[] | undefined) ?? base.skills.filter((skill) => skill.kind === kind));
  return {
    bands: (items.bands as GameBand[] | undefined) ?? base.bands,
    characters: (items.characters as GameCharacter[] | undefined) ?? base.characters,
    skills,
    members: (items.members as GameMember[] | undefined) ?? base.members,
    snapshots: (items.snapshots as GameSnapshot[] | undefined) ?? base.snapshots,
    songs: (items.songs as GameSong[] | undefined) ?? base.songs,
    memberLevels: (items["member-levels"] as GameLevelRate[] | undefined) ?? base.memberLevels,
    snapshotLevels: (items["snapshot-levels"] as GameLevelRate[] | undefined) ?? base.snapshotLevels,
  };
}

/** Splits a category into the units that are compared and written. A level curve is one unit. */
function units(name: CategoryName, items: unknown[]): [string, unknown][] {
  if (name !== "member-levels" && name !== "snapshot-levels") return (items as { gameId: number }[]).map((item) => [String(item.gameId), item]);
  const groups = new Map<number, GameLevelRate[]>();
  for (const row of items as GameLevelRate[]) (groups.get(row.group) ?? groups.set(row.group, []).get(row.group)!).push(row);
  return [...groups].map(([group, rows]) => [String(group), rows.sort((a, b) => a.level - b.level)]);
}

export interface SaveResult { written: Record<string, number>; total: number }

/** Writes new and changed records only. Runs inside the caller's transaction. */
export async function saveItems(tx: Tx, region: Region, items: [CategoryName, unknown[]][], source: { version: string; at: Date; url: string }): Promise<SaveResult> {
  const known = new Map((await tx.importRecord.findMany({ where: { region } })).map((row) => [`${row.category}/${row.key}`, row.hash]));
  const written: Record<string, number> = {};
  let sourceId: string | undefined;
  let total = 0;
  for (const [name, list] of items) {
    const changed = units(name, list).map(([key, item]) => ({ key, item, hash: fingerprint(item) })).filter(({ key, hash }) => known.get(`${name}/${key}`) !== hash);
    written[name] = changed.length;
    total += changed.length;
    if (changed.length === 0) continue;
    sourceId ??= (await tx.dataSource.create({ data: { name: "haneoka-api", url: source.url, region, fetchedAt: source.at, version: source.version } })).id;
    await write(tx, region, name, changed.map(({ item }) => item), sourceId);
    for (const { key, hash } of changed) await tx.importRecord.upsert({ where: { region_category_key: { region, category: name, key } }, create: { region, category: name, key, hash }, update: { hash } });
  }
  return { written, total };
}

async function write(tx: Tx, region: Region, name: CategoryName, items: unknown[], sourceId: string): Promise<void> {
  const kind = SKILL_KIND_OF[name];
  if (kind) return writeSkills(tx, region, kind, items as GameSkill[], sourceId);
  switch (name) {
    case "bands":
      for (const { gameId, name: title } of items as GameBand[]) await tx.band.upsert({ where: { region_gameId: { region, gameId } }, create: { region, gameId, name: title, sourceId }, update: { name: title, sourceId } });
      return;
    case "characters":
      for (const { gameId, ...rest } of items as GameCharacter[]) await tx.character.upsert({ where: { region_gameId: { region, gameId } }, create: { region, gameId, ...rest, sourceId }, update: { ...rest, sourceId } });
      return;
    case "members": return writeMembers(tx, region, items as GameMember[], sourceId);
    case "snapshots": return writeSnapshots(tx, region, items as GameSnapshot[], sourceId);
    case "songs": return writeSongs(tx, region, items as GameSong[], sourceId);
    default: return writeCurves(tx, region, name === "member-levels" ? "MEMBER" : "SNAPSHOT", items as GameLevelRate[][], sourceId);
  }
}

async function writeSkills(tx: Tx, region: Region, kind: SkillKind, skills: GameSkill[], sourceId: string): Promise<void> {
  const effects: Prisma.SkillEffectCreateManyInput[] = [];
  for (const { gameId, effects: list, name, description, gekisoType, categories } of skills) {
    const data = { name, description, gekisoType, categories, sourceId };
    const { id: skillId } = await tx.skill.upsert({ where: { region_kind_gameId: { region, kind, gameId } }, create: { region, kind, gameId, ...data }, update: data });
    await tx.skillEffect.deleteMany({ where: { skillId } });
    list.forEach(({ targetIds, ...effect }, position) => effects.push({ skillId, position, ...effect, targetIds: [...targetIds] }));
  }
  await inChunks(effects, (data) => tx.skillEffect.createMany({ data }));
}

const skillIds = async (tx: Tx, region: Region) => new Map((await tx.skill.findMany({ where: { region }, select: { id: true, kind: true, gameId: true } })).map((skill) => [`${skill.kind}:${skill.gameId}`, skill.id]));

function link(ids: Map<string, string>, kind: SkillKind, gameId: number): string {
  const id = ids.get(`${kind}:${gameId}`);
  if (!id) throw new Error(`${kind} skill ${gameId} is not in the database`);
  return id;
}

async function writeMembers(tx: Tx, region: Region, members: GameMember[], sourceId: string): Promise<void> {
  const ids = await skillIds(tx, region);
  for (const { gameId, max, tagIds, liveSkillId, gekisoSkillId, leaderSkillId, releasedAt, ...rest } of members) {
    const data = {
      ...rest, maxPerformance: max.performance, maxTechnique: max.technique, maxVisual: max.visual, specialtyTagIds: tagIds, releasedAt: date(releasedAt), sourceId,
      liveSkillId: link(ids, "LIVE", liveSkillId), gekisoSkillId: link(ids, "GEKISO", gekisoSkillId), leaderSkillId: link(ids, "LEADER", leaderSkillId),
    };
    await tx.memberCard.upsert({ where: { region_gameId: { region, gameId } }, create: { region, gameId, ...data }, update: data });
  }
}

async function writeSnapshots(tx: Tx, region: Region, snapshots: GameSnapshot[], sourceId: string): Promise<void> {
  const ids = await skillIds(tx, region);
  for (const { gameId, max, characterIds, skills, releasedAt, ...rest } of snapshots) {
    const data = { ...rest, maxPerformanceBp: max.performance, maxTechniqueBp: max.technique, maxVisualBp: max.visual, releasedAt: date(releasedAt), sourceId };
    const { id: snapshotId } = await tx.snapshotCard.upsert({ where: { region_gameId: { region, gameId } }, create: { region, gameId, ...data }, update: data });
    await tx.snapshotCharacter.deleteMany({ where: { snapshotId } });
    await tx.snapshotSkill.deleteMany({ where: { snapshotId } });
    await tx.snapshotCharacter.createMany({ data: characterIds.map((characterId) => ({ region, snapshotId, characterId })) });
    await tx.snapshotSkill.createMany({ data: skills.map((skill) => ({ region, snapshotId, skillId: link(ids, skill.kind, skill.gameId) })) });
  }
}

async function writeSongs(tx: Tx, region: Region, songs: GameSong[], sourceId: string): Promise<void> {
  for (const { gameId, charts, sections, releasedAt, ...rest } of songs) {
    const data = { ...rest, releasedAt: date(releasedAt), sourceId };
    const { id: songId } = await tx.song.upsert({ where: { region_gameId: { region, gameId } }, create: { region, gameId, ...data }, update: data });
    for (const { difficulty, level, noteCount, tenthNotes } of charts) {
      const name = DIFFICULTIES[difficulty]!;
      const chart = { level, noteCount, tenthNotes, convertedNoteCount: tenthNotes === null ? null : convertedNoteCount(noteCount - tenthNotes, tenthNotes), sourceId };
      // Saved scores and results can point at a chart, so it is updated in place.
      await tx.songChart.upsert({ where: { songId_difficulty: { songId, difficulty: name } }, create: { region, songId, difficulty: name, ...chart }, update: chart });
    }
    await tx.songSection.deleteMany({ where: { songId } });
    await tx.songSection.createMany({ data: sections.map((type, index) => ({ songId, index: index + 1, type, sourceId })) });
  }
}

async function writeCurves(tx: Tx, region: Region, cardKind: string, curves: GameLevelRate[][], sourceId: string): Promise<void> {
  for (const rows of curves) {
    await tx.levelRate.deleteMany({ where: { region, cardKind, group: rows[0]!.group } });
    await inChunks(rows, (part) => tx.levelRate.createMany({ data: part.map(({ group, level, rate }) => ({ region, cardKind, group, level, performanceBp: rate, techniqueBp: rate, visualBp: rate, sourceId })) }));
  }
}

const numbers = (value: Prisma.JsonValue | null) => (Array.isArray(value) ? (value as number[]) : []);
const time = (value: Date | null) => value?.getTime() ?? null;
/** The importer always writes these; a null here means the row came from somewhere else. */
function present<T>(value: T | null, what: string): T {
  if (value === null) throw new Error(`${what} is not filled in`);
  return value;
}

export async function readGameData(db: PrismaClient, region: Region): Promise<GameData> {
  const where = { region };
  const orderBy = { gameId: "asc" } as const;
  // Records entered by hand can be incomplete, so only imported ones are read.
  const imported = new Set((await db.importRecord.findMany({ where, select: { category: true, key: true } })).map((row) => `${row.category}/${row.key}`));
  const from = (category: string) => (row: { gameId: number }) => imported.has(`${category}/${row.gameId}`);
  const [bands, characters, skills, members, snapshots, songs, rates] = await Promise.all([
    db.band.findMany({ where, orderBy }),
    db.character.findMany({ where, orderBy }),
    db.skill.findMany({ where, orderBy: [{ kind: "asc" }, { gameId: "asc" }], include: { effects: { orderBy: { position: "asc" } } } }),
    db.memberCard.findMany({ where, orderBy, include: { liveSkill: { select: { gameId: true } }, gekisoSkill: { select: { gameId: true } }, leaderSkill: { select: { gameId: true } } } }),
    db.snapshotCard.findMany({ where, orderBy, include: { characters: true, skills: { include: { skill: { select: { kind: true, gameId: true } } } } } }),
    db.song.findMany({ where, orderBy, include: { charts: true, sections: { orderBy: { index: "asc" } } } }),
    db.levelRate.findMany({ where, orderBy: [{ group: "asc" }, { level: "asc" }] }),
  ]);
  const curve = (kind: string) => rates.filter((row) => row.cardKind === kind).map((row) => ({ group: row.group, level: row.level, rate: row.performanceBp }));
  const categoryOf = Object.fromEntries(Object.entries(SKILL_KIND_OF).map(([name, kind]) => [kind, name]));
  return {
    bands: bands.filter(from("bands")).map(({ gameId, name }) => ({ gameId, name })),
    characters: characters.filter(from("characters")).map(({ gameId, name, bandId }) => ({ gameId, name, bandId: present(bandId, "Band") })),
    skills: skills.filter((skill) => from(categoryOf[skill.kind]!)(skill)).map(({ kind, gameId, name, description, gekisoType, categories, effects }) => ({
      kind, gameId, name, description, gekisoType, categories: numbers(categories),
      effects: effects.map(({ id: _id, skillId: _skill, position: _position, targetIds, ...effect }) => ({ ...effect, targetIds: numbers(targetIds) })),
    })),
    members: members.filter(from("members")).map((card) => ({
      gameId: card.gameId, characterId: card.characterId, characterName: present(card.characterName, "Character name"), name: card.name, rarity: card.rarity, attribute: present(card.attribute, "Type"),
      max: { performance: present(card.maxPerformance, "Performance"), technique: present(card.maxTechnique, "Technique"), visual: present(card.maxVisual, "Visual") },
      levelGroup: present(card.levelGroup, "Level curve"), tagIds: numbers(card.specialtyTagIds),
      liveSkillId: present(card.liveSkill, "LIVE skill").gameId, gekisoSkillId: present(card.gekisoSkill, "GEKISO skill").gameId, leaderSkillId: present(card.leaderSkill, "Leader Skill").gameId, releasedAt: time(card.releasedAt),
    })),
    snapshots: snapshots.filter(from("snapshots")).map((card) => ({
      gameId: card.gameId, name: card.name, rarity: card.rarity, attribute: present(card.attribute, "Type"),
      max: { performance: present(card.maxPerformanceBp, "Performance"), technique: present(card.maxTechniqueBp, "Technique"), visual: present(card.maxVisualBp, "Visual") },
      levelGroup: present(card.levelGroup, "Level curve"), characterIds: card.characters.map((row) => row.characterId),
      skills: card.skills.map(({ skill }) => ({ kind: skill.kind as "SNAPSHOT_LIVE" | "SNAPSHOT_GEKISO", gameId: skill.gameId })), releasedAt: time(card.releasedAt),
    })),
    songs: songs.filter(from("songs")).map((song) => ({
      gameId: song.gameId, title: song.title, artist: song.artist, bandId: song.bandId, attribute: present(song.attribute, "Type"), tagIds: numbers(song.tagIds), lengthMs: song.lengthMs, releasedAt: time(song.releasedAt),
      charts: song.charts.map((chart) => ({ difficulty: DIFFICULTIES.indexOf(chart.difficulty as (typeof DIFFICULTIES)[number]), level: chart.level, noteCount: chart.noteCount, tenthNotes: chart.tenthNotes })).sort((a, b) => a.difficulty - b.difficulty),
      sections: song.sections.map((section) => section.type),
    })),
    memberLevels: curve("MEMBER"),
    snapshotLevels: curve("SNAPSHOT"),
  };
}
