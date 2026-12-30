// Works out an imported card's current stats and skills from its catalog data and the
// player's progress, and merges new imports without touching that progress.
import { memberBase } from "../engine/member-base.ts";
import { snapshotRate } from "../engine/power.ts";
import type { Region } from "./team-validation.ts";
import { LEVEL_CAP, type CardRecord, type LevelRates, type Rarity, type SnapshotRecord, type SongRecord, type StatValues, type Workspace } from "./workspace.ts";

const UNKNOWN: StatValues = { performance: null, technique: null, visual: null };

/** Each Training stage after the first raises the level cap by 10. */
export const levelCap = (rarity: Rarity, training: number): number => LEVEL_CAP[rarity] - (5 - training) * 10;

export function deriveCard(workspace: Workspace, card: CardRecord): CardRecord {
  const { catalog, region } = card;
  if (!catalog) return card;
  const levelRate = card.level === null ? undefined : workspace.levelRates[region].member[catalog.levelGroup]?.[card.level - 1];
  const base = levelRate === undefined ? UNKNOWN : memberBase({
    max: catalog.max, levelRate, training: card.training, awakening: card.awakening,
    characterRank: workspace.characterRanks[region][card.character] ?? 1,
    totalCharacterRank: workspace.totalCharacterRank[region] ?? 0,
  });
  return { ...card, base, liveSkill: catalog.live[card.liveSkillLevel - 1] ?? null, leaderSkill: catalog.leader[card.awakening - 1] ?? [] };
}

export function deriveSnapshot(workspace: Workspace, snapshot: SnapshotRecord): SnapshotRecord {
  const { catalog } = snapshot;
  if (!catalog) return snapshot;
  const rate = snapshot.level === null ? undefined : workspace.levelRates[snapshot.region].snapshot[catalog.levelGroup]?.[snapshot.level - 1];
  if (rate === undefined) return { ...snapshot, percent: UNKNOWN };
  const { performance, technique, visual } = catalog.max;
  return { ...snapshot, percent: { performance: snapshotRate(performance, rate), technique: snapshotRate(technique, rate), visual: snapshotRate(visual, rate) } };
}

/** Call after anything that many cards depend on changes, such as ranks or level tables. */
export const deriveAll = (workspace: Workspace): Workspace => ({
  ...workspace,
  cards: workspace.cards.map((card) => deriveCard(workspace, card)),
  snapshots: workspace.snapshots.map((snapshot) => deriveSnapshot(workspace, snapshot)),
});

export interface CatalogImport {
  region: Region;
  cards: CardRecord[];
  snapshots: SnapshotRecord[];
  songs: SongRecord[];
  levelRates: LevelRates;
  /** Records that were left out, with the reason. */
  skipped: string[];
}

function merge<T extends { id: string }>(current: readonly T[], incoming: readonly T[], keep: (old: T, next: T) => T): T[] {
  const next = new Map(incoming.map((item) => [item.id, item]));
  const updated = current.map((item) => { const fresh = next.get(item.id); next.delete(item.id); return fresh ? keep(item, fresh) : item; });
  return [...updated, ...next.values()];
}

/** Refreshes imported data. What the player owns, levels and notes stay; hand-typed records are untouched. */
export function applyImport(workspace: Workspace, data: CatalogImport, at: string): Workspace {
  const { region } = data;
  return deriveAll({
    ...workspace,
    cards: merge(workspace.cards, data.cards, (old, next) => ({ ...next, owned: old.owned, level: old.level, training: old.training, awakening: old.awakening, liveSkillLevel: old.liveSkillLevel, note: old.note || next.note })),
    snapshots: merge(workspace.snapshots, data.snapshots, (old, next) => ({ ...next, owned: old.owned, level: old.level, limitBreak: old.limitBreak, note: old.note || next.note })),
    songs: merge(workspace.songs, data.songs, (old, next) => ({ ...next, skillTimesMs: old.skillTimesMs, note: old.note || next.note })),
    levelRates: { ...workspace.levelRates, [region]: data.levelRates },
    importedAt: { ...workspace.importedAt, [region]: at },
  });
}
