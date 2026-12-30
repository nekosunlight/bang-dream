import test from "node:test";
import assert from "node:assert/strict";
import { computeTeamPower, type MemberSetup, type TeamSetup } from "../src/engine/team-power.ts";
import { EngineInputError } from "../src/engine/validate.ts";

const base = { performance: 1000, technique: 1000, visual: 1000 };
const member = (position: number, over: Partial<MemberSetup> = {}): MemberSetup => ({ position, band: "A", attribute: "Ruby", base, awakening: 1, tagMatches: false, snapshot: null, ...over });
const team = (members: MemberSetup[], over: Partial<TeamSetup> = {}): TeamSetup => ({ members, songAttribute: null, bandItemLevels: { A: 0, B: 0 }, leaderEffects: [], ...over });

test("Type Link compares the two cards, not the song", () => {
  const snapshot = { attribute: "Ruby", limitBreak: 2, basisPoints: { performance: 0, technique: 0, visual: 0 } };
  assert.equal(computeTeamPower(team([member(1, { snapshot })])).total, 3300);
  assert.equal(computeTeamPower(team([member(1, { snapshot: { ...snapshot, attribute: "Jade" } })], { songAttribute: "Jade" })).total, 3000);
});

test("song bonuses need a song and scale with Awakening", () => {
  const card = member(1, { awakening: 4, tagMatches: true });
  assert.equal(computeTeamPower(team([card])).total, 3000);
  assert.equal(computeTeamPower(team([card], { songAttribute: "Jade" })).total, 3600);
  assert.equal(computeTeamPower(team([card], { songAttribute: "Ruby" })).total, 4200);
});

test("leader effects reach only their targets, and percentages on one stat add up first", () => {
  const members = [member(1, { base: { performance: 101, technique: 0, visual: 0 } }), member(2, { band: "B", attribute: "Jade" })];
  const run = (target: TeamSetup["leaderEffects"][number]["target"]) =>
    computeTeamPower(team(members, { leaderEffects: [{ stats: ["performance"], basisPoints: 1000, target }] })).members.map((m) => m.stats.performance.points.leader);
  assert.deepEqual(run({ kind: "ALL" }), [10, 100]);
  assert.deepEqual(run({ kind: "BAND", band: "B" }), [0, 100]);
  assert.deepEqual(run({ kind: "ATTRIBUTE", attribute: "Ruby" }), [10, 0]);
  assert.deepEqual(run({ kind: "POSITIONS", positions: [2] }), [0, 100]);
  const half = { stats: ["performance"], basisPoints: 50, target: { kind: "ALL" } } as const;
  // 0.5% + 0.5% of 101 = 1.01 -> 1. Flooring each first would give 0.
  assert.equal(computeTeamPower(team(members, { leaderEffects: [half, half] })).members[0]!.stats.performance.points.leader, 1);
});

test("stages outside 1-5 and bands without item levels are refused", () => {
  for (const awakening of [0, 6]) assert.throws(() => computeTeamPower(team([member(1, { awakening })])), EngineInputError);
  assert.throws(() => computeTeamPower(team([member(1, { band: "C" })])), EngineInputError);
});
