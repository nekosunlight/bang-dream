// Turns a team from the workspace into engine input, and explains what is missing.
import type { Stat } from "../engine/effects.ts";
import { estimateFullCombo, estimateSkillGain, type ScoreEstimate } from "../engine/estimate.ts";
import { computeTeamPower, STATS, type LeaderEffect, type MemberSetup, type PerStat, type TeamPower } from "../engine/team-power.ts";
import { LEADER_POSITION, MAX_TEAM_SIZE, validateTeam, type TeamIssue } from "./team-validation.ts";
import type { CardRecord, ChartRecord, Difficulty, LeaderSkillEffect, SnapshotRecord, SongRecord, StatValues, TeamRecord, Workspace } from "./workspace.ts";

const STAT_LABEL: Record<Stat, string> = { performance: "Performance", technique: "Technique", visual: "Visual" };

export interface TeamAnalysis {
  cards: (CardRecord | null)[];
  snapshots: (SnapshotRecord | null)[];
  song: SongRecord | null;
  /** Things that are wrong or missing. The member concerned is left out of the total. */
  problems: string[];
  /** Values that were not entered and count as nothing in the total. */
  gaps: string[];
  power: TeamPower | null;
  /** Five usable members and no problems. */
  complete: boolean;
}

const sameTag = (a: readonly string[], b: readonly string[]) => a.some((tag) => b.some((other) => other.toLowerCase() === tag.toLowerCase()));

function allStats(values: StatValues): PerStat | string[] {
  const missing = STATS.filter((stat) => values[stat] === null).map((stat) => STAT_LABEL[stat]);
  return missing.length > 0 ? missing : (values as PerStat);
}

function toLeaderEffect(effect: LeaderSkillEffect, cards: readonly (CardRecord | null)[]): LeaderEffect {
  const { target } = effect;
  const base = { stats: effect.stats === "all" ? STATS : [effect.stats], basisPoints: effect.basisPoints };
  if (target.kind === "ALL") return { ...base, target };
  if (target.kind === "BAND") return { ...base, target: { kind: "BAND", band: target.value } };
  if (target.kind === "ATTRIBUTE") return { ...base, target: { kind: "ATTRIBUTE", attribute: target.value } };
  const positions = cards.flatMap((card, index) => (card && sameTag(card.skillTypes, [target.value]) ? [index + 1] : []));
  return { ...base, target: { kind: "POSITIONS", positions } };
}

/** Runs the saved-team rules on workspace records. */
export function teamIssues(workspace: Workspace, team: TeamRecord): TeamIssue[] {
  const characters = new Map<string, number>();
  // Cards typed by hand have only a name; it stands in for the character id.
  const characterId = (name: string) => {
    const key = name.trim().toLowerCase();
    if (!characters.has(key)) characters.set(key, characters.size + 1);
    return characters.get(key)!;
  };
  const collection = { id: team.region, region: team.region };
  const slots = team.slots.flatMap(({ cardId, snapshotId }, index) => {
    if (cardId === null) return [];
    const card = workspace.cards.find((item) => item.id === cardId);
    const snapshot = workspace.snapshots.find((item) => item.id === snapshotId);
    const owned = (item: { id: string; region: TeamRecord["region"] }) => ({ id: item.id, cardId: item.id, collectionId: item.region, region: item.region });
    return [{
      position: index + 1,
      member: card ? { ...owned(card), characterId: characterId(card.character) } : null,
      ...(snapshotId === null ? {} : { snapshot: snapshot ? owned(snapshot) : null }),
    }];
  });
  return validateTeam({ collection, slots });
}

const ISSUE_TEXT: Partial<Record<TeamIssue["code"], string>> = {
  DUPLICATE_CHARACTER: "this character is already on the team",
  DUPLICATE_MEMBER: "this card is already on the team",
  DUPLICATE_SNAPSHOT: "this Snapshot is already equipped on another member",
  WRONG_REGION: "this card belongs to the other region",
  MEMBER_NOT_FOUND: "this card is no longer in your collection",
  SNAPSHOT_NOT_FOUND: "this Snapshot is no longer in your collection",
};

export function describeIssues(issues: readonly TeamIssue[]): string[] {
  // A record from the other region breaks the collection rule too; say it once.
  return issues.filter((issue) => issue.code !== "WRONG_COLLECTION").map((issue) => `Position ${issue.position}: ${ISSUE_TEXT[issue.code] ?? issue.message}`);
}

/** Why a card cannot go in a position, or null when it can. */
export function whyNotCard(workspace: Workspace, team: TeamRecord, position: number, card: CardRecord): string | null {
  if (!card.owned) return "Not owned";
  const slots = team.slots.map((slot, index) => (index === position - 1 ? { ...slot, cardId: card.id } : slot));
  const known = new Set(teamIssues(workspace, team).map((issue) => issue.code));
  const added = teamIssues(workspace, { ...team, slots }).find((issue) => issue.code.startsWith("DUPLICATE_") && !known.has(issue.code));
  if (added) return added.code === "DUPLICATE_MEMBER" ? "On the team" : "Same character on the team";
  return card.region === team.region ? null : "Other region";
}

export function analyzeTeam(workspace: Workspace, team: TeamRecord, songId: string | null = team.songId): TeamAnalysis {
  const cards = team.slots.map((slot) => workspace.cards.find((card) => card.id === slot.cardId) ?? null);
  const snapshots = team.slots.map((slot) => workspace.snapshots.find((item) => item.id === slot.snapshotId) ?? null);
  const song = workspace.songs.find((item) => item.id === songId) ?? null;
  const problems = describeIssues(teamIssues(workspace, team));
  const gaps: string[] = [];

  const members = cards.flatMap((card, index): MemberSetup[] => {
    if (!card) return [];
    const position = index + 1;
    const snapshot = snapshots[index] ?? null;
    const base = allStats(card.base);
    const percent = snapshot ? allStats(snapshot.percent) : null;
    if (Array.isArray(base)) problems.push(`Position ${position}: ${card.character} has no base ${base.join(", ")}`);
    if (Array.isArray(percent)) problems.push(`Position ${position}: Snapshot ${snapshot!.name} has no ${percent.join(", ")} %`);
    if (Array.isArray(base) || Array.isArray(percent)) return [];
    return [{
      position, band: card.band, attribute: card.attribute, base, awakening: card.awakening,
      tagMatches: song !== null && sameTag(card.tags, song.tags),
      snapshot: snapshot && percent ? { attribute: snapshot.attribute, limitBreak: snapshot.limitBreak, basisPoints: percent } : null,
    }];
  });

  const bandItemLevels: Record<string, number> = {};
  for (const band of new Set(members.map((member) => member.band))) {
    const level = workspace.bandItemLevels[team.region][band] ?? null;
    if (level === null) gaps.push(`Band Items for ${band} are not set`);
    bandItemLevels[band] = level ?? 0;
  }
  const leader = cards[LEADER_POSITION - 1];
  if (leader && leader.leaderSkill.length === 0 && !leader.catalog?.leaderUnsupported.length) gaps.push(`${leader.character} has no Leader Skill entered`);
  for (const part of leader?.catalog?.leaderUnsupported ?? []) gaps.push(`Leader Skill of ${leader!.character}: ${part}`);
  const imported = cards.filter((card) => card?.catalog);
  const unranked = imported.filter((card) => workspace.characterRanks[team.region][card!.character] === undefined).map((card) => card!.character);
  if (unranked.length > 0) gaps.push(`Character Rank is not set for ${unranked.join(", ")}`);
  if (imported.length > 0 && workspace.totalCharacterRank[team.region] === null) gaps.push("Total Character Rank is not set");
  if (members.length > 0 && !leader) gaps.push("There is no Leader in position 3");
  if (song && song.attribute === null) gaps.push(`${song.title} has no Type entered`);

  let power: TeamPower | null = null;
  try {
    power = computeTeamPower({ members, songAttribute: song?.attribute ?? null, bandItemLevels, leaderEffects: (leader?.leaderSkill ?? []).map((effect) => toLeaderEffect(effect, cards)) });
  } catch (error) {
    problems.push(`Could not calculate: ${error instanceof Error ? error.message : String(error)}`);
  }
  return { cards, snapshots, song, problems, gaps, power, complete: problems.length === 0 && members.length === MAX_TEAM_SIZE };
}

export interface SongEstimate extends ScoreEstimate {
  /** One entry per member whose LIVE skill can be estimated. Empty when the song length is unknown. */
  skillGains: { position: number; points: number }[];
}

/** Returns the reason as text when the song cannot be estimated. */
export function estimateSong(analysis: TeamAnalysis, difficulty: Difficulty): SongEstimate | string {
  const { song, power, cards } = analysis;
  if (!analysis.complete || !power) return "Needs five complete members";
  if (!song) return "Choose a song";
  const chart = song.charts.find((item) => item.difficulty === difficulty);
  const missing = chart ? missingChartData(chart) : `No ${difficulty} chart entered`;
  if (!chart || missing) return missing!;
  try {
    const estimate = estimateFullCombo(power.total, { chartLevel: chart.level!, fullNotes: chart.noteCount! - chart.tenthNotes!, tenthNotes: chart.tenthNotes! });
    const { lengthMs } = song;
    const skillGains = lengthMs === null ? [] : cards.flatMap((card, index) =>
      card?.liveSkill ? [{ position: index + 1, points: estimateSkillGain(estimate.score, card.liveSkill, lengthMs) }] : []);
    return { ...estimate, skillGains };
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

export function missingChartData(chart: ChartRecord): string | null {
  const missing = [chart.level === null && "level", chart.noteCount === null && "note count", chart.tenthNotes === null && "slide tick and trace count"].filter(Boolean);
  if (missing.length > 0) return `Needs the ${chart.difficulty} ${missing.join(", ")}`;
  return chart.tenthNotes! > chart.noteCount! ? "More ticks and traces than notes" : null;
}
