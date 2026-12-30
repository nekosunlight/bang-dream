import test from "node:test";
import assert from "node:assert/strict";
import { assertSkillSlot, assertSourceRegion } from "../src/services/import-validation.ts";
import { buildOptimizationResult, isProvenOptimal, type OptimizationRun } from "../src/services/optimization-result.ts";
import { assertValidTeam, TeamValidationError, validateTeam, type OwnedCard, type OwnedMember, type TeamSlotInput } from "../src/services/team-validation.ts";

const collection = { id: "c1", region: "GLOBAL" } as const;
const member = (n: number, over: Partial<OwnedMember> = {}): OwnedMember => ({ id: `m${n}`, collectionId: "c1", region: "GLOBAL", cardId: `card${n}`, characterId: n, ...over });
const snapshot = (n: number, over: Partial<OwnedCard> = {}): OwnedCard => ({ id: `s${n}`, collectionId: "c1", region: "GLOBAL", cardId: `snap${n}`, ...over });
const full = (): TeamSlotInput[] => [1, 2, 3, 4, 5].map((n) => ({ position: n, member: member(n), snapshot: snapshot(n) }));
const codes = (slots: TeamSlotInput[], requireComplete = false) => validateTeam({ collection, slots }, { requireComplete }).map((issue) => issue.code);
const withFirst = (change: Partial<TeamSlotInput>) => full().map((slot, i) => (i === 0 ? { ...slot, ...change } : slot));

test("a full team is valid; Snapshots are optional", () => {
  assert.deepEqual(codes(full(), true), []);
  assert.deepEqual(codes([1, 2, 3, 4, 5].map((n) => ({ position: n, member: member(n) })), true), []);
});

test("drafts may be incomplete, calculations may not", () => {
  const noLeader = full().filter((slot) => slot.position !== 3);
  assert.deepEqual(codes(noLeader), []);
  const issues = validateTeam({ collection, slots: noLeader }, { requireComplete: true });
  assert.deepEqual(issues.map((issue) => issue.message), ["Position 3 (Leader) is empty"]);
});

test("positions outside 1-5, reused positions and a sixth member are refused", () => {
  for (const position of [0, 6, -1, 1.5, NaN]) assert.deepEqual(codes(withFirst({ position })), ["INVALID_POSITION"]);
  assert.deepEqual(codes(withFirst({ position: 2 })), ["DUPLICATE_POSITION"]);
  assert.deepEqual(codes([...full(), { position: 6, member: member(6) }]), ["TOO_MANY_MEMBERS", "INVALID_POSITION"]);
});

test("duplicate members, characters and Snapshots are refused", () => {
  assert.deepEqual(codes(withFirst({ member: member(2) })), ["DUPLICATE_MEMBER"]);
  assert.deepEqual(codes(withFirst({ member: member(1, { characterId: 2 }) })), ["DUPLICATE_CHARACTER"]);
  assert.deepEqual(codes(withFirst({ snapshot: snapshot(2) })), ["DUPLICATE_SNAPSHOT"]);
});

test("cards from another collection or region, and missing cards, are refused", () => {
  assert.deepEqual(codes(withFirst({ member: member(1, { collectionId: "c2" }) })), ["WRONG_COLLECTION"]);
  assert.deepEqual(codes(withFirst({ snapshot: snapshot(1, { collectionId: "c2" }) })), ["WRONG_COLLECTION"]);
  assert.deepEqual(codes(withFirst({ member: member(1, { region: "JP" }) })), ["WRONG_REGION"]);
  assert.deepEqual(codes(withFirst({ snapshot: snapshot(1, { region: "JP" }) })), ["WRONG_REGION"]);
  assert.deepEqual(codes(withFirst({ member: null, snapshot: null })), ["MEMBER_NOT_FOUND", "SNAPSHOT_NOT_FOUND"]);
});

test("assertValidTeam reports every problem at once", () => {
  const slots = withFirst({ position: 9, member: member(1, { collectionId: "c2" }) });
  assert.throws(() => assertValidTeam({ collection, slots }), (error) => error instanceof TeamValidationError && error.issues.length === 2);
});

test("import checks: source region and skill kind", () => {
  assert.doesNotThrow(() => assertSourceRegion({ id: "d", region: null }, "JP"));
  assert.throws(() => assertSourceRegion({ id: "d", region: "JP" }, "GLOBAL"), /read for JP/);
  assert.doesNotThrow(() => assertSkillSlot("snapshotSkill", { id: "k", kind: "SNAPSHOT_GEKISO" }));
  assert.throws(() => assertSkillSlot("leaderSkill", { id: "k", kind: "LIVE" }), /cannot use LIVE/);
});

test("only a completed search with nothing left can be proven optimal", () => {
  assert.equal(isProvenOptimal({ status: "COMPLETE", unresolvedBranches: 0 }), true);
  assert.equal(isProvenOptimal({ status: "COMPLETE", unresolvedBranches: 1 }), false);
  assert.equal(isProvenOptimal({ status: "COMPLETE", unresolvedBranches: null }), false);
  assert.equal(isProvenOptimal({ status: "STOPPED", unresolvedBranches: 0 }), false);
  assert.equal(isProvenOptimal({ status: "HEURISTIC", unresolvedBranches: 0 }), false);
});

test("optimization results need sources, a chart for scores, and inputs that cover the teams", () => {
  const stat = { base: 0, points: { snapshot: 0, typeLink: 0, bandItems: 0, songAttribute: 0, specialtyTag: 0, leader: 0 }, total: 0 };
  const run: OptimizationRun = {
    region: "GLOBAL", collectionId: "c1", chartId: null, objective: "TOTAL_POWER", engineVersion: "0.2.0", settings: {},
    inputs: { members: [{ gameId: 1, level: 1, trainingStage: 1, awakeningStage: 1, liveSkillLevel: 1, gekisoSkillLevel: 1 }], snapshots: [] },
    teams: [{ rank: 1, totalPower: 0, estimatedScore: null, slots: [{ position: 3, memberGameId: 1, snapshotGameId: null, stats: { performance: stat, technique: stat, visual: stat } }] }],
    outcome: { status: "STOPPED", unresolvedBranches: 12 }, sourceIds: ["d1", "d1"],
  };
  const row = buildOptimizationResult(run);
  assert.equal(row.provenOptimal, false);
  assert.deepEqual(row.sources, { create: [{ sourceId: "d1" }] });
  assert.throws(() => buildOptimizationResult({ ...run, sourceIds: [] }), /DataSource/);
  assert.throws(() => buildOptimizationResult({ ...run, engineVersion: " " }), /engineVersion/);
  assert.throws(() => buildOptimizationResult({ ...run, objective: "SONG_SCORE" }), /needs a chart/);
  assert.throws(() => buildOptimizationResult({ ...run, inputs: { members: [], snapshots: [] } }), /not in inputs/);
});
