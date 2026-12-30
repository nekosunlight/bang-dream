// Adds up Total Power for a team from the per-stat rules in power.ts.
// Conditions: https://haneoka.com/en/guides/power/ and /guides/leader/ (read 2026-12-30)
import type { Stat } from "./effects.ts";
import { computeStat, type StatBonuses, type StatBreakdown } from "./power.ts";
import { assertInteger, EngineInputError, toSafeNumber } from "./validate.ts";

export const STATS = ["performance", "technique", "visual"] as const satisfies readonly Stat[];

export type PerStat = Record<Stat, number>;

export interface SnapshotSetup {
  attribute: string;
  /** 1-5. Sets the Type Link bonus. */
  limitBreak: number;
  /** Stat percentages at the Snapshot's current level, basis points. */
  basisPoints: PerStat;
}

export interface MemberSetup {
  position: number;
  band: string;
  attribute: string;
  /** Level + Training + Awakening + Character Rank, before any bonus. */
  base: PerStat;
  /** 1-5. Sets the song type and specialty tag bonuses. */
  awakening: number;
  /** One of the song's tags matches one of the card's specialty tags. */
  tagMatches: boolean;
  snapshot: SnapshotSetup | null;
}

export type LeaderTarget =
  | { kind: "ALL" }
  | { kind: "BAND"; band: string }
  | { kind: "ATTRIBUTE"; attribute: string }
  /** For conditions this model has no data for, such as LIVE or GEKISO skill type. */
  | { kind: "POSITIONS"; positions: readonly number[] };

export interface LeaderEffect {
  stats: readonly Stat[];
  basisPoints: number;
  target: LeaderTarget;
}

export interface TeamSetup {
  members: readonly MemberSetup[];
  /** null = no song chosen, so no song bonuses. */
  songAttribute: string | null;
  /** Sum of the levels of a band's five items. Every band on the team must be listed. */
  bandItemLevels: Readonly<Record<string, number>>;
  /** The Leader's effects. Pass an empty list when there is no Leader. */
  leaderEffects: readonly LeaderEffect[];
}

export interface MemberPower {
  position: number;
  stats: Record<Stat, StatBreakdown>;
  total: number;
}

export interface TeamPower {
  members: MemberPower[];
  total: number;
}

/** 5% per stage: Awakening for song bonuses, Limit Break for Type Link. */
function stageBonus(field: string, stage: number): number {
  assertInteger(field, stage, 1);
  if (stage > 5) throw new EngineInputError(field, `must be 1-5, got ${stage}`);
  return stage * 500;
}

function isTargeted(target: LeaderTarget, member: MemberSetup): boolean {
  switch (target.kind) {
    case "ALL": return true;
    case "BAND": return member.band === target.band;
    case "ATTRIBUTE": return member.attribute === target.attribute;
    case "POSITIONS": return target.positions.includes(member.position);
  }
}

function sum(field: string, values: readonly number[]): number {
  return toSafeNumber(field, values.reduce((total, value) => total + BigInt(value), 0n));
}

export function computeTeamPower(team: TeamSetup): TeamPower {
  const members = team.members.map((member): MemberPower => {
    const { snapshot } = member;
    const songStage = stageBonus("awakening", member.awakening);
    const linkStage = snapshot ? stageBonus("limitBreak", snapshot.limitBreak) : 0;
    const itemLevels = team.bandItemLevels[member.band];
    assertInteger(`bandItemLevels.${member.band}`, itemLevels);

    const stat = (name: Stat): StatBreakdown => {
      const hits = team.leaderEffects.filter((effect) => effect.stats.includes(name) && isTargeted(effect.target, member));
      for (const effect of hits) assertInteger("leaderEffect", effect.basisPoints);
      const bonuses: StatBonuses = {
        snapshot: snapshot ? snapshot.basisPoints[name] : 0,
        typeLink: snapshot && snapshot.attribute === member.attribute ? linkStage : 0,
        bandItems: itemLevels * 10, // 0.1% per item level
        songAttribute: team.songAttribute === member.attribute ? songStage : 0,
        specialtyTag: team.songAttribute !== null && member.tagMatches ? songStage : 0,
        leader: sum("leader", hits.map((effect) => effect.basisPoints)),
      };
      return computeStat(member.base[name], bonuses);
    };

    const stats = { performance: stat("performance"), technique: stat("technique"), visual: stat("visual") };
    return { position: member.position, stats, total: sum("memberTotal", STATS.map((name) => stats[name].total)) };
  });
  return { members, total: sum("teamTotal", members.map((member) => member.total)) };
}
