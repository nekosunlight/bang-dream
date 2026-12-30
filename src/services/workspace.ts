// Everything the player enters, kept in the browser. Field names follow prisma/schema.prisma so
// the data can move to the database once the importer exists.
import type { Stat } from "../engine/effects.ts";
import { STATS, type PerStat } from "../engine/team-power.ts";
import { LEADER_POSITION, MAX_TEAM_SIZE, type Region } from "./team-validation.ts";

// Names and level caps from the Haneoka and SPICA guides (read 2026-12-30). Form choices only.
export const REGIONS = [{ value: "GLOBAL", label: "Global" }, { value: "JP", label: "JP" }] as const satisfies readonly { value: Region; label: string }[];
export const BANDS = ["MyGO!!!!!", "Ave Mujica", "Mugendai MewType", "millsage", "Ikka Dumb Rock!"] as const;
export const ATTRIBUTES = ["Ruby", "Amber", "Jade", "Azure", "Violet"] as const;
export const RARITIES = ["R", "SR", "SSR", "BD"] as const;
export const LEVEL_CAP: Record<Rarity, number> = { R: 70, SR: 80, SSR: 90, BD: 90 };
export const DIFFICULTIES = ["Easy", "Normal", "Hard", "Expert"] as const;

export type Attribute = (typeof ATTRIBUTES)[number];
export type Rarity = (typeof RARITIES)[number];
export type Difficulty = (typeof DIFFICULTIES)[number];
export type StatValues = Record<Stat, number | null>;

/** null always means "not entered", never zero. */
export interface LiveSkill {
  /** 2000 = score up, 2004 = score up on PERFECT or better. See engine/effects.ts. */
  effectType: 2000 | 2004;
  basisPoints: number;
  durationMs: number;
}

export interface LeaderSkillEffect {
  stats: Stat | "all";
  basisPoints: number;
  target: { kind: "ALL" } | { kind: "BAND" | "ATTRIBUTE" | "SKILL_TYPE"; value: string };
}

/** Imported facts about a card. The player's own progress is kept outside this. */
export interface CardCatalog {
  gameId: number;
  characterId: number;
  max: PerStat;
  levelGroup: number;
  liveName: string;
  leaderName: string;
  /** Index 0 is skill level 1. null = the skill cannot be calculated. */
  live: (LiveSkill | null)[];
  /** Index 0 is Awakening 1, which is Leader Skill level 1. */
  leader: LeaderSkillEffect[][];
  /** Parts of the Leader Skill that are left out of calculations. */
  leaderUnsupported: string[];
}

export interface SnapshotCatalog {
  gameId: number;
  max: PerStat;
  levelGroup: number;
}

export interface CardRecord {
  id: string;
  region: Region;
  character: string;
  name: string;
  band: string;
  attribute: Attribute;
  rarity: Rarity;
  owned: boolean;
  level: number | null;
  training: number;
  awakening: number;
  liveSkillLevel: number;
  /** null for cards typed in by hand. For imported cards, `base`, `liveSkill` and `leaderSkill`
   *  are worked out from this and the progress above by services/catalog.ts. */
  catalog: CardCatalog | null;
  /** Level + Training + Awakening + Character Rank, before bonuses. */
  base: StatValues;
  tags: string[];
  /** LIVE and GEKISO skill types, such as COMBO or LIFE. Some Leader Skills target these. */
  skillTypes: string[];
  liveSkill: LiveSkill | null;
  leaderSkill: LeaderSkillEffect[];
  note: string;
}

export interface SnapshotRecord {
  id: string;
  region: Region;
  name: string;
  attribute: Attribute;
  owned: boolean;
  level: number | null;
  limitBreak: number;
  catalog: SnapshotCatalog | null;
  /** Stat percentages at the current level, basis points. */
  percent: StatValues;
  note: string;
}

export interface ChartRecord {
  difficulty: Difficulty;
  level: number | null;
  noteCount: number | null;
  /** How many of those notes are worth a tenth (slide ticks and traces). */
  tenthNotes: number | null;
}

export interface SongRecord {
  id: string;
  /** null for songs typed in by hand. */
  gameId: number | null;
  region: Region;
  title: string;
  band: string;
  attribute: Attribute | null;
  tags: string[];
  lengthMs: number | null;
  skillTimesMs: number[];
  charts: ChartRecord[];
  note: string;
}

export interface TeamSlot {
  cardId: string | null;
  snapshotId: string | null;
}

export interface TeamRecord {
  id: string;
  region: Region;
  name: string;
  /** Always five; index 0 is position 1. */
  slots: TeamSlot[];
  songId: string | null;
  difficulty: Difficulty;
  targetPower: number | null;
}

export interface Activity {
  at: string;
  region: Region;
  action: "saved" | "deleted";
  teamId: string;
  teamName: string;
  /** Total Power at that moment. null when the team was not complete. */
  totalPower: number | null;
}

/** Level curves by group. Index 0 is level 1; values are basis points of the maximum. */
export interface LevelRates {
  member: Record<string, number[]>;
  snapshot: Record<string, number[]>;
}

export interface Workspace {
  version: 1;
  region: Region;
  profileName: string;
  cards: CardRecord[];
  snapshots: SnapshotRecord[];
  songs: SongRecord[];
  teams: TeamRecord[];
  drafts: Record<Region, TeamRecord>;
  activity: Activity[];
  /** Summed level of each band's five items. */
  bandItemLevels: Record<Region, Record<string, number | null>>;
  /** By character name. */
  characterRanks: Record<Region, Record<string, number>>;
  /** Sum over all characters on the account. */
  totalCharacterRank: Record<Region, number | null>;
  levelRates: Record<Region, LevelRates>;
  /** When card data was last imported. */
  importedAt: Record<Region, string | null>;
}

export const newId = (): string =>
  globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;

export const emptyTeam = (region: Region, name = "New team"): TeamRecord => ({
  id: newId(), region, name, songId: null, difficulty: "Expert", targetPower: null,
  slots: Array.from({ length: MAX_TEAM_SIZE }, () => ({ cardId: null, snapshotId: null })),
});

export const emptyWorkspace = (): Workspace => ({
  version: 1, region: "GLOBAL", profileName: "", cards: [], snapshots: [], songs: [], teams: [], activity: [],
  drafts: { GLOBAL: emptyTeam("GLOBAL"), JP: emptyTeam("JP") },
  bandItemLevels: { GLOBAL: {}, JP: {} },
  characterRanks: { GLOBAL: {}, JP: {} },
  totalCharacterRank: { GLOBAL: null, JP: null },
  levelRates: { GLOBAL: { member: {}, snapshot: {} }, JP: { member: {}, snapshot: {} } },
  importedAt: { GLOBAL: null, JP: null },
});

// ───────── Team edits. Each returns a new team. ─────────

const withSlots = (team: TeamRecord, change: (slots: TeamSlot[]) => void): TeamRecord => {
  const slots = team.slots.map((slot) => ({ ...slot }));
  change(slots);
  return { ...team, slots };
};

export const setCard = (team: TeamRecord, position: number, cardId: string | null): TeamRecord =>
  withSlots(team, (slots) => {
    const slot = slots[position - 1]!;
    slot.cardId = cardId;
    if (cardId === null) slot.snapshotId = null;
  });

export const setSnapshot = (team: TeamRecord, position: number, snapshotId: string | null): TeamRecord =>
  withSlots(team, (slots) => { slots[position - 1]!.snapshotId = snapshotId; });

export const swapPositions = (team: TeamRecord, a: number, b: number): TeamRecord =>
  withSlots(team, (slots) => { [slots[a - 1], slots[b - 1]] = [slots[b - 1]!, slots[a - 1]!]; });

/** The Leader is whoever stands in the centre, so choosing a Leader is a swap. */
export const makeLeader = (team: TeamRecord, position: number): TeamRecord => swapPositions(team, position, LEADER_POSITION);

const forget = (team: TeamRecord, kind: "cardId" | "snapshotId", id: string): TeamRecord =>
  withSlots(team, (slots) => {
    for (const slot of slots) {
      if (slot[kind] !== id) continue;
      slot[kind] = null;
      if (kind === "cardId") slot.snapshotId = null;
    }
  });

const mapTeams = (workspace: Workspace, change: (team: TeamRecord) => TeamRecord): Pick<Workspace, "teams" | "drafts"> => ({
  teams: workspace.teams.map(change),
  drafts: { GLOBAL: change(workspace.drafts.GLOBAL), JP: change(workspace.drafts.JP) },
});

export const removeCard = (w: Workspace, id: string): Workspace =>
  ({ ...w, cards: w.cards.filter((card) => card.id !== id), ...mapTeams(w, (team) => forget(team, "cardId", id)) });
export const removeSnapshot = (w: Workspace, id: string): Workspace =>
  ({ ...w, snapshots: w.snapshots.filter((item) => item.id !== id), ...mapTeams(w, (team) => forget(team, "snapshotId", id)) });
export const removeSong = (w: Workspace, id: string): Workspace =>
  ({ ...w, songs: w.songs.filter((song) => song.id !== id), ...mapTeams(w, (team) => (team.songId === id ? { ...team, songId: null } : team)) });

/** How many teams (saved or open) use a record, for the delete warning. */
export function teamsUsing(workspace: Workspace, id: string): number {
  const teams = new Map([...workspace.teams, workspace.drafts.GLOBAL, workspace.drafts.JP].map((team) => [`${team.id}:${JSON.stringify(team.slots)}`, team]));
  const used = [...teams.values()].filter((team) => team.songId === id || team.slots.some((slot) => slot.cardId === id || slot.snapshotId === id));
  return new Set(used.map((team) => team.id)).size;
}

export function putRecord<T extends { id: string }>(list: readonly T[], record: T): T[] {
  return list.some((item) => item.id === record.id) ? list.map((item) => (item.id === record.id ? record : item)) : [...list, record];
}

const ACTIVITY_LIMIT = 200;

export function saveTeam(workspace: Workspace, team: TeamRecord, totalPower: number | null, at: string): Workspace {
  const entry: Activity = { at, region: team.region, action: "saved", teamId: team.id, teamName: team.name, totalPower };
  return {
    ...workspace,
    teams: putRecord(workspace.teams, team),
    drafts: { ...workspace.drafts, [team.region]: team },
    activity: [...workspace.activity, entry].slice(-ACTIVITY_LIMIT),
  };
}

export function deleteTeam(workspace: Workspace, id: string, at: string): Workspace {
  const team = workspace.teams.find((item) => item.id === id);
  if (!team) return workspace;
  const entry: Activity = { at, region: team.region, action: "deleted", teamId: id, teamName: team.name, totalPower: null };
  const open = workspace.drafts[team.region].id === id;
  return {
    ...workspace,
    teams: workspace.teams.filter((item) => item.id !== id),
    drafts: open ? { ...workspace.drafts, [team.region]: emptyTeam(team.region) } : workspace.drafts,
    activity: [...workspace.activity, entry].slice(-ACTIVITY_LIMIT),
  };
}

// ───────── Published example ─────────

const EXAMPLE_NOTE = "Example published in Haneoka's Total Power guide. Expected power: 271,866.";
const EXAMPLE_TAG = "Tag not named in the guide";

/** Adds the worked example from https://haneoka.com/en/guides/power/ and opens it as a team. */
export function addExample(workspace: Workspace): Workspace {
  const region = "GLOBAL";
  const card: CardRecord = {
    id: "example-card", region, character: "Soyo Nagasaki", name: "Twilight Trace", band: "MyGO!!!!!", attribute: "Ruby", rarity: "SSR",
    owned: true, level: 90, training: 5, awakening: 3, liveSkillLevel: 1, catalog: null, base: { performance: 35_970, technique: 45_662, visual: 34_891 }, tags: [EXAMPLE_TAG], skillTypes: [],
    liveSkill: null, leaderSkill: [{ stats: "technique", basisPoints: 9900, target: { kind: "BAND", value: "MyGO!!!!!" } }], note: EXAMPLE_NOTE,
  };
  const snapshot: SnapshotRecord = {
    id: "example-snapshot", region, name: "Wavering for a Lifetime", attribute: "Ruby", owned: true, level: null, limitBreak: 5, catalog: null,
    percent: { performance: 3100, technique: 4000, visual: 3100 }, note: EXAMPLE_NOTE,
  };
  const song: SongRecord = {
    id: "example-song", gameId: null, region, title: "Ichijitsusenshu", band: "", attribute: "Ruby", tags: [EXAMPLE_TAG], lengthMs: null, skillTimesMs: [],
    charts: [], note: "The guide does not give this song's length, level or note count.",
  };
  const team = { ...setSnapshot(setCard({ ...emptyTeam(region, "Published example"), id: "example-team" }, LEADER_POSITION, card.id), LEADER_POSITION, snapshot.id), songId: song.id };
  const levels = workspace.bandItemLevels.GLOBAL;
  return {
    ...workspace, region,
    cards: putRecord(workspace.cards, card), snapshots: putRecord(workspace.snapshots, snapshot), songs: putRecord(workspace.songs, song),
    drafts: { ...workspace.drafts, GLOBAL: team },
    bandItemLevels: { ...workspace.bandItemLevels, GLOBAL: { ...levels, "MyGO!!!!!": levels["MyGO!!!!!"] ?? 50 } },
  };
}

// ───────── Reading typed text ─────────

/** "45,662" -> 45662. null when it is not a whole number. */
export function parseInteger(text: string): number | null {
  const clean = text.trim().replaceAll(",", "");
  if (!/^\d+$/.test(clean)) return null;
  const value = Number(clean);
  return Number.isSafeInteger(value) ? value : null;
}

/** "28.93" -> 2893 basis points, read digit by digit so nothing is rounded. */
export function parsePercent(text: string): number | null {
  const match = /^(\d{1,6})(?:\.(\d{1,2}))?$/.exec(text.trim().replace(/%$/, "").trim());
  return match ? Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0")) : null;
}

export const formatPercent = (basisPoints: number): string => String(basisPoints / 100);

/** "1:52", "1:52.5" or "112.5" -> milliseconds. */
export function parseTime(text: string): number | null {
  const match = /^(?:(\d{1,3}):)?(\d{1,4})(?:\.(\d{1,3}))?$/.exec(text.trim());
  if (!match || (match[1] !== undefined && Number(match[2]) > 59)) return null;
  return (Number(match[1] ?? 0) * 60 + Number(match[2])) * 1000 + Number((match[3] ?? "").padEnd(3, "0"));
}

export function formatTime(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  const rest = ms % 1000;
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}${rest ? `.${String(rest).padStart(3, "0").replace(/0+$/, "")}` : ""}`;
}

export const parseList = (text: string): string[] => [...new Set(text.split(",").map((part) => part.trim()).filter(Boolean))];

export const basePower = (card: CardRecord): number | null => {
  const values = STATS.map((stat) => card.base[stat]);
  return values.some((value) => value === null) ? null : values.reduce<number>((sum, value) => sum + value!, 0);
};
