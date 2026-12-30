// Reads a workspace from storage or an import file. Nothing is repaired silently: the first
// thing that is wrong is reported with its path, and the file is refused.
import { STATS } from "../engine/team-power.ts";
import { MAX_TEAM_SIZE } from "./team-validation.ts";
import { ATTRIBUTES, DIFFICULTIES, RARITIES, type Workspace } from "./workspace.ts";

export class WorkspaceFileError extends Error {
  constructor(path: string, problem: string) {
    super(`${path || "file"}: ${problem}`);
    this.name = "WorkspaceFileError";
  }
}

type Check = (value: unknown, path: string) => void;

const fail = (path: string, problem: string): never => { throw new WorkspaceFileError(path, problem); };
const text: Check = (v, p) => { if (typeof v !== "string") fail(p, "expected text"); };
const name: Check = (v, p) => { if (typeof v !== "string" || !v.trim()) fail(p, "must not be empty"); };
const flag: Check = (v, p) => { if (typeof v !== "boolean") fail(p, "expected true or false"); };
const count = (min = 0, max = Number.MAX_SAFE_INTEGER): Check => (v, p) => {
  if (typeof v !== "number" || !Number.isSafeInteger(v) || v < min || v > max) fail(p, max === Number.MAX_SAFE_INTEGER ? `expected a whole number of at least ${min}` : `expected a whole number from ${min} to ${max}`);
};
const oneOf = (options: readonly unknown[]): Check => (v, p) => { if (!options.includes(v)) fail(p, `expected one of ${options.join(", ")}`); };
const optional = (check: Check): Check => (v, p) => { if (v !== null) check(v, p); };
const list = (check: Check, length?: number): Check => (v, p) => {
  if (!Array.isArray(v)) return fail(p, "expected a list");
  if (length !== undefined && v.length !== length) fail(p, `expected ${length} items`);
  v.forEach((item, index) => check(item, `${p}[${index}]`));
};
const object = (shape: Record<string, Check>): Check => (v, p) => {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return fail(p, "expected an object");
  for (const [key, check] of Object.entries(shape)) check((v as Record<string, unknown>)[key], p ? `${p}.${key}` : key);
};
const record = (check: Check): Check => (v, p) => {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return fail(p, "expected an object");
  for (const [key, item] of Object.entries(v)) check(item, `${p}.${key}`);
};

const region = oneOf(["GLOBAL", "JP"]);
const stage = count(1, 5);
const stats = object({ performance: optional(count()), technique: optional(count()), visual: optional(count()) });

const leaderTarget: Check = (v, p) => {
  object({ kind: oneOf(["ALL", "BAND", "ATTRIBUTE", "SKILL_TYPE"]) })(v, p);
  if ((v as { kind: string }).kind !== "ALL") object({ value: name })(v, p);
};
const leaderEffect = object({ stats: oneOf(["all", ...STATS]), basisPoints: count(), target: leaderTarget });
const perStat = object({ performance: count(), technique: count(), visual: count() });
const liveSkill = object({ effectType: oneOf([2000, 2004]), basisPoints: count(), durationMs: count(1) });
const card = object({
  id: name, region, character: name, name: text, band: name, attribute: oneOf(ATTRIBUTES), rarity: oneOf(RARITIES), owned: flag,
  level: optional(count(1, 90)), training: stage, awakening: stage, liveSkillLevel: stage, base: stats, tags: list(name), skillTypes: list(name),
  liveSkill: optional(liveSkill), leaderSkill: list(leaderEffect), note: text,
  catalog: optional(object({
    gameId: count(), characterId: count(), max: perStat, levelGroup: count(), liveName: text, leaderName: text,
    live: list(optional(liveSkill), 5), leader: list(list(leaderEffect), 5), leaderUnsupported: list(text),
  })),
});
const snapshot = object({ id: name, region, name, attribute: oneOf(ATTRIBUTES), owned: flag, level: optional(count(1, 90)), limitBreak: stage, percent: stats, note: text, catalog: optional(object({ gameId: count(), max: perStat, levelGroup: count() })) });
const song = object({
  id: name, gameId: optional(count()), region, title: name, band: text, attribute: optional(oneOf(ATTRIBUTES)), tags: list(name), lengthMs: optional(count(1)), skillTimesMs: list(count()),
  charts: list(object({ difficulty: oneOf(DIFFICULTIES), level: optional(count(1)), noteCount: optional(count(1)), tenthNotes: optional(count()) })), note: text,
});
const team = object({
  id: name, region, name, songId: optional(name), difficulty: oneOf(DIFFICULTIES), targetPower: optional(count(1)),
  slots: list(object({ cardId: optional(name), snapshotId: optional(name) }), MAX_TEAM_SIZE),
});
const rates = record(list(count(0, 10_000)));
const rateTables = object({ member: rates, snapshot: rates });
const levels = record(optional(count(0, 1000)));
const byRegion = (check: Check) => object({ GLOBAL: check, JP: check });
const workspace = object({
  version: oneOf([1]), region, profileName: text, cards: list(card), snapshots: list(snapshot), songs: list(song), teams: list(team),
  drafts: byRegion(team), bandItemLevels: byRegion(levels),
  characterRanks: byRegion(record(count(1))), totalCharacterRank: byRegion(optional(count())), levelRates: byRegion(rateTables), importedAt: byRegion(optional(name)),
  activity: list(object({ at: name, region, action: oneOf(["saved", "deleted"]), teamId: name, teamName: text, totalPower: optional(count()) })),
});

export function readWorkspace(source: string): Workspace {
  let value: unknown;
  try {
    value = JSON.parse(source);
  } catch {
    return fail("", "is not valid JSON");
  }
  workspace(value, "");
  const data = value as Workspace;
  for (const key of ["cards", "snapshots", "songs", "teams"] as const) {
    if (new Set(data[key].map((item) => item.id)).size !== data[key].length) fail(key, "contains the same id twice");
  }
  return data;
}
