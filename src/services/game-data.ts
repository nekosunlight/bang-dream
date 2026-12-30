// The game data the app keeps, in one shape for the importer, the database and the views.
// Raw ids from the source are kept as they are; views turn them into names.
import type { RawSkillEffect, SkillKind } from "../engine/effects.ts";
import type { PerStat } from "../engine/team-power.ts";

export type GekisoType = "COMBO" | "JUST" | "LUCK";

export interface GameBand { gameId: number; name: string }
export interface GameCharacter { gameId: number; name: string; bandId: number }

export interface GameEffect extends Omit<RawSkillEffect, "kind"> {
  level: number;
  triggerType: number | null;
  triggerConditionGroup: number | null;
}
export interface GameSkill {
  kind: SkillKind;
  gameId: number;
  name: string;
  description: string | null;
  gekisoType: GekisoType | null;
  categories: number[];
  effects: GameEffect[];
}

export interface GameMember {
  gameId: number;
  characterId: number;
  characterName: string;
  name: string;
  rarity: number;
  attribute: number;
  max: PerStat;
  levelGroup: number;
  tagIds: number[];
  liveSkillId: number;
  gekisoSkillId: number;
  leaderSkillId: number;
  /** Earliest release time in ms. null = the source gives none. */
  releasedAt: number | null;
}
export interface GameSnapshot {
  gameId: number;
  name: string;
  rarity: number;
  attribute: number;
  max: PerStat;
  levelGroup: number;
  characterIds: number[];
  skills: { kind: "SNAPSHOT_LIVE" | "SNAPSHOT_GEKISO"; gameId: number }[];
  releasedAt: number | null;
}
export interface GameChart { difficulty: number; level: number; noteCount: number; tenthNotes: number | null }
export interface GameSong {
  gameId: number;
  title: string;
  artist: string | null;
  bandId: number | null;
  attribute: number;
  tagIds: number[];
  lengthMs: number | null;
  releasedAt: number | null;
  charts: GameChart[];
  /** GEKISO type of sections 1, 2 and 3. */
  sections: GekisoType[];
}
export interface GameLevelRate { group: number; level: number; rate: number }

export interface GameData {
  bands: GameBand[];
  characters: GameCharacter[];
  skills: GameSkill[];
  members: GameMember[];
  snapshots: GameSnapshot[];
  songs: GameSong[];
  memberLevels: GameLevelRate[];
  snapshotLevels: GameLevelRate[];
}

export const emptyGameData = (): GameData => ({ bands: [], characters: [], skills: [], members: [], snapshots: [], songs: [], memberLevels: [], snapshotLevels: [] });

/** Every category must be complete before the data counts as initialized. Order = import order. */
export const CATEGORIES = [
  { name: "bands", label: "Bands", resource: "bands" },
  { name: "characters", label: "Characters", resource: "characters" },
  { name: "live-skills", label: "LIVE skills", resource: "skills" },
  { name: "leader-skills", label: "Leader Skills", resource: "leader-skills" },
  { name: "gekiso-skills", label: "GEKISO skills", resource: "gekisou-skills" },
  { name: "snapshot-live-skills", label: "Snapshot LIVE skills", resource: "support-skills" },
  { name: "snapshot-gekiso-skills", label: "Snapshot GEKISO skills", resource: "gekisou-support-skills" },
  { name: "member-levels", label: "Member level curves", resource: "progression/views/member-card-levels" },
  { name: "snapshot-levels", label: "Snapshot level curves", resource: "progression/views/support-card-levels" },
  { name: "members", label: "Member cards", resource: "cards" },
  { name: "snapshots", label: "Snapshots", resource: "support-cards" },
  { name: "songs", label: "Songs, charts and sections", resource: "songs" },
] as const;

export type CategoryName = (typeof CATEGORIES)[number]["name"];

export const SKILL_KIND_OF: Partial<Record<CategoryName, SkillKind>> = {
  "live-skills": "LIVE",
  "leader-skills": "LEADER",
  "gekiso-skills": "GEKISO",
  "snapshot-live-skills": "SNAPSHOT_LIVE",
  "snapshot-gekiso-skills": "SNAPSHOT_GEKISO",
};

/** What the status endpoint sends to the page. */
export type GameDataStatus = "NOT_INITIALIZED" | "INITIALIZING" | "READY" | "PARTIAL" | "FAILED";
export interface CategoryStatus {
  name: string;
  label: string;
  expected: number | null;
  retrieved: number | null;
  imported: number | null;
  failed: number | null;
  withheld: number[];
  problems: string[];
}
export interface GameDataReport {
  region: "GLOBAL" | "JP";
  status: GameDataStatus;
  currentCategory: string | null;
  startedAt: string | null;
  lastCheckedAt: string | null;
  lastSuccessAt: string | null;
  /** null = nothing saved yet. Changes whenever game data changes. */
  dataUpdatedAt: string | null;
  sourceVersion: string | null;
  error: string | null;
  categories: CategoryStatus[];
  logs: { at: string; level: string; category: string | null; message: string }[];
}
