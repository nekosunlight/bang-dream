// Builds OptimizationResult rows that can be reproduced later.
import type { StatBreakdown } from "../engine/power.ts";
import type { Region } from "./team-validation.ts";

export type Objective = "TOTAL_POWER" | "SONG_SCORE" | "GEKISO_COMBO" | "GEKISO_JUST" | "GEKISO_LUCK" | "BALANCED";
export type SearchStatus = "COMPLETE" | "STOPPED" | "HEURISTIC";

export interface SearchOutcome {
  status: SearchStatus;
  /** Branches neither evaluated nor ruled out by a valid bound. null = not counted. */
  unresolvedBranches: number | null;
}

/** The only place that decides provenOptimal. Callers cannot set it. */
export function isProvenOptimal(outcome: SearchOutcome): boolean {
  return outcome.status === "COMPLETE" && outcome.unresolvedBranches === 0;
}

/** Card state as used in the run, by game id, so it survives later collection edits. */
export interface MemberInput {
  gameId: number;
  level: number;
  trainingStage: number;
  awakeningStage: number;
  liveSkillLevel: number;
  gekisoSkillLevel: number;
}

export interface SnapshotInput {
  gameId: number;
  level: number;
  limitBreak: number;
}

export interface RankedTeam {
  rank: number;
  slots: {
    position: number;
    memberGameId: number;
    snapshotGameId: number | null;
    stats: { performance: StatBreakdown; technique: StatBreakdown; visual: StatBreakdown };
  }[];
  totalPower: number;
  /** Always an estimate; in-game results go in VerifiedScore. null for pure Power searches. */
  estimatedScore: {
    mean: number;
    min: number;
    max: number;
    /** Gain of each member's skill, by position, averaged over skill orders. */
    skillContribution: { position: number; points: number }[];
  } | null;
}

export interface OptimizationRun {
  region: Region;
  collectionId: string;
  chartId: string | null;
  objective: Objective;
  engineVersion: string;
  settings: Record<string, unknown>;
  inputs: { members: MemberInput[]; snapshots: SnapshotInput[] };
  teams: RankedTeam[];
  outcome: SearchOutcome;
  /** DataSource ids of every import the run read. */
  sourceIds: string[];
}

export function buildOptimizationResult(run: OptimizationRun) {
  const { outcome, sourceIds, ...data } = run;
  if (run.engineVersion.trim() === "") throw new Error("engineVersion is required");
  if (sourceIds.length === 0) throw new Error("At least one DataSource is required to reproduce a result");
  if (run.objective !== "TOTAL_POWER" && run.chartId === null) throw new Error(`${run.objective} needs a chart`);
  const { status, unresolvedBranches } = outcome;
  if (unresolvedBranches !== null && (!Number.isSafeInteger(unresolvedBranches) || unresolvedBranches < 0)) {
    throw new Error("unresolvedBranches must be a non-negative integer or null");
  }

  const members = new Set(run.inputs.members.map((card) => card.gameId));
  const snapshots = new Set(run.inputs.snapshots.map((card) => card.gameId));
  for (const team of run.teams) {
    for (const slot of team.slots) {
      if (!members.has(slot.memberGameId)) throw new Error(`Team ${team.rank} uses member ${slot.memberGameId}, which is not in inputs`);
      if (slot.snapshotGameId !== null && !snapshots.has(slot.snapshotGameId)) {
        throw new Error(`Team ${team.rank} uses snapshot ${slot.snapshotGameId}, which is not in inputs`);
      }
    }
  }

  return {
    ...data,
    searchStatus: status,
    unresolvedBranches,
    provenOptimal: isProvenOptimal(outcome),
    sources: { create: [...new Set(sourceIds)].map((sourceId) => ({ sourceId })) },
  };
}
