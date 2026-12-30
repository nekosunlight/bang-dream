import test from "node:test";
import assert from "node:assert/strict";
import { estimateFullCombo, estimateSkillGain } from "../src/engine/estimate.ts";
import { noteScore } from "../src/engine/score.ts";
import { analyzeTeam, estimateSong, whyNotCard } from "../src/services/team-analysis.ts";
import { readWorkspace, WorkspaceFileError } from "../src/services/workspace-file.ts";
import {
  addExample, deleteTeam, emptyWorkspace, formatTime, makeLeader, parseInteger, parsePercent, parseTime, removeCard, removeSong,
  saveTeam, setCard, setSnapshot, swapPositions, teamsUsing, type CardRecord, type Workspace,
} from "../src/services/workspace.ts";

const card = (n: number, over: Partial<CardRecord> = {}): CardRecord => ({
  id: `c${n}`, region: "GLOBAL", character: `Test ${n}`, name: "", band: "MyGO!!!!!", attribute: "Ruby", rarity: "SR", owned: true, level: 1, training: 1, awakening: 1, liveSkillLevel: 1, catalog: null,
  base: { performance: 1000, technique: 1000, visual: 1000 }, tags: [], skillTypes: [], liveSkill: null, leaderSkill: [], note: "", ...over,
});

/** Five plain cards in positions 1-5. */
function fullTeam(over: Partial<Workspace> = {}): Workspace {
  const w: Workspace = { ...emptyWorkspace(), cards: [1, 2, 3, 4, 5].map((n) => card(n)), bandItemLevels: { GLOBAL: { "MyGO!!!!!": 0 }, JP: {} }, ...over };
  w.drafts.GLOBAL = [1, 2, 3, 4, 5].reduce((team, n) => setCard(team, n, `c${n}`), w.drafts.GLOBAL);
  return w;
}

test("PUBLISHED power: Soyo's whole table through the app's own data model", () => {
  const w = addExample(emptyWorkspace());
  const [soyo] = analyzeTeam(w, w.drafts.GLOBAL).power!.members;
  assert.deepEqual(soyo!.stats.performance.points, { snapshot: 11_150, typeLink: 8_992, bandItems: 1_798, songAttribute: 5_395, specialtyTag: 5_395, leader: 0 });
  assert.deepEqual(soyo!.stats.technique.points, { snapshot: 18_264, typeLink: 11_415, bandItems: 2_283, songAttribute: 6_849, specialtyTag: 6_849, leader: 45_205 });
  assert.deepEqual(soyo!.stats.visual.points, { snapshot: 10_816, typeLink: 8_722, bandItems: 1_744, songAttribute: 5_233, specialtyTag: 5_233, leader: 0 });
  assert.equal(soyo!.total, 271_866);
});

test("PUBLISHED power: without a Snapshot Soyo drops to 202,507", () => {
  const w = addExample(emptyWorkspace());
  assert.equal(analyzeTeam(w, setSnapshot(w.drafts.GLOBAL, 3, null)).power!.total, 202_507);
});

test("a card without a base stat is left out and reported, never counted as zero", () => {
  const w = fullTeam();
  w.cards[1] = card(2, { base: { performance: 1000, technique: null, visual: 1000 } });
  const analysis = analyzeTeam(w, w.drafts.GLOBAL);
  assert.equal(analysis.power!.members.length, 4);
  assert.equal(analysis.complete, false);
  assert.deepEqual(analysis.problems, ["Position 2: Test 2 has no base Technique"]);
});

test("values that count as nothing are listed as gaps", () => {
  const w = fullTeam({ bandItemLevels: { GLOBAL: {}, JP: {} } });
  assert.deepEqual(analyzeTeam(w, w.drafts.GLOBAL).gaps, ["Band Items for MyGO!!!!! are not set", "Test 3 has no Leader Skill entered"]);
  assert.ok(analyzeTeam(w, setCard(w.drafts.GLOBAL, 3, null)).gaps.includes("There is no Leader in position 3"));
});

test("only the centre card's Leader Skill counts, and it can target a skill type", () => {
  const w = fullTeam();
  w.cards[0] = card(1, { leaderSkill: [{ stats: "all", basisPoints: 1000, target: { kind: "SKILL_TYPE", value: "combo" } }] });
  w.cards[4] = card(5, { skillTypes: ["COMBO"] });
  assert.equal(analyzeTeam(w, w.drafts.GLOBAL).power!.total, 15_000);
  const led = makeLeader(w.drafts.GLOBAL, 1);
  assert.deepEqual(led.slots.map((slot) => slot.cardId), ["c3", "c2", "c1", "c4", "c5"]);
  assert.equal(analyzeTeam(w, led).power!.total, 15_300);
});

test("moving a member moves the Snapshot too", () => {
  const w = addExample(emptyWorkspace());
  assert.deepEqual(swapPositions(w.drafts.GLOBAL, 3, 1).slots[0], { cardId: "example-card", snapshotId: "example-snapshot" });
});

test("cards that would break a team rule are refused with a reason", () => {
  const w = fullTeam();
  w.cards.push(card(6), card(7, { character: "test 1 " }), card(8, { owned: false }), card(9, { region: "JP" }));
  const why = (id: string, position: number) => whyNotCard(w, w.drafts.GLOBAL, position, w.cards.find((item) => item.id === id)!);
  assert.equal(why("c6", 1), null);
  assert.equal(why("c1", 2), "On the team");
  assert.equal(why("c7", 2), "Same character on the team");
  assert.equal(why("c7", 1), null); // replaces the card with the same character
  assert.equal(why("c8", 1), "Not owned");
  assert.equal(why("c9", 1), "Other region");
});

test("deleting a card or song clears it from every team", () => {
  let w = addExample(emptyWorkspace());
  w = saveTeam(w, w.drafts.GLOBAL, null, "2026-12-30T00:00:00Z");
  assert.equal(teamsUsing(w, "example-card"), 1);
  w = removeSong(removeCard(w, "example-card"), "example-song");
  for (const team of [w.teams[0]!, w.drafts.GLOBAL]) {
    assert.deepEqual(team.slots[2], { cardId: null, snapshotId: null });
    assert.equal(team.songId, null);
  }
});

test("saving records activity and updates in place; deleting closes the open team", () => {
  let w = fullTeam();
  const team = w.drafts.GLOBAL;
  w = saveTeam(w, team, 100, "2026-12-30T00:00:00Z");
  w = saveTeam(w, { ...team, name: "Renamed" }, 200, "2026-12-30T00:01:00Z");
  assert.deepEqual([w.teams.length, w.teams[0]!.name, w.activity.map((entry) => entry.totalPower)], [1, "Renamed", [100, 200]]);
  w = deleteTeam(w, team.id, "2026-12-30T00:02:00Z");
  assert.equal(w.teams.length, 0);
  assert.notEqual(w.drafts.GLOBAL.id, team.id);
});

test("score estimate: equals the note formula summed by hand, inside its bounds", () => {
  const song = { totalPower: 1_600_000, chartLevel: 25, convertedNoteCount: 12 };
  const estimate = estimateFullCombo(1_600_000, { chartLevel: 25, fullNotes: 12, tenthNotes: 0 });
  const note = (comboBefore: number) => noteScore(song, { weightTenths: 10, judgement: "PERFECT", comboBefore });
  assert.equal(estimate.score, 10 * note(0) + 2 * note(10));
  assert.deepEqual([estimate.lowest, estimate.highest], [estimate.score, estimate.score]);
  const mixed = estimateFullCombo(1_600_000, { chartLevel: 25, fullNotes: 498, tenthNotes: 244 });
  assert.ok(mixed.lowest < mixed.score && mixed.score < mixed.highest);
  assert.throws(() => estimateFullCombo(1, { chartLevel: 25, fullNotes: 0, tenthNotes: 0 }), /convertedNoteCount/);
});

test("skill estimate is share of the song times the bonus", () => {
  assert.equal(estimateSkillGain(1_000_000, { basisPoints: 13_000, durationMs: 5000 }, 100_000), 65_000);
  assert.throws(() => estimateSkillGain(1, { basisPoints: 1, durationMs: 2 }, 1));
});

test("a song is estimated only when every number it needs is there", () => {
  const w = fullTeam();
  w.cards[0] = card(1, { liveSkill: { effectType: 2000, basisPoints: 10_000, durationMs: 5000 } });
  const chart = { difficulty: "Expert", level: 25, noteCount: 742, tenthNotes: 244 } as const;
  w.songs = [{ id: "s", gameId: null, region: "GLOBAL", title: "Test song", band: "", attribute: "Ruby", tags: [], lengthMs: 100_000, skillTimesMs: [], charts: [chart], note: "" }];
  const run = () => estimateSong(analyzeTeam(w, w.drafts.GLOBAL, "s"), "Expert");
  const estimate = run();
  assert.ok(typeof estimate !== "string");
  assert.deepEqual(estimate.skillGains, [{ position: 1, points: Math.floor(estimate.score / 20) }]);
  w.songs[0]!.charts = [{ ...chart, tenthNotes: null }];
  assert.equal(run(), "Needs the Expert slide tick and trace count");
  assert.equal(estimateSong(analyzeTeam(w, setCard(w.drafts.GLOBAL, 1, null), "s"), "Expert"), "Needs five complete members");
});

test("typed numbers are read exactly, anything else is refused", () => {
  assert.deepEqual(["45,662", " 7 ", "0", "", "-1", "1.5", "abc"].map(parseInteger), [45_662, 7, 0, null, null, null, null]);
  assert.deepEqual(["28.93", "31", "31%", "0.1", "", "-1", "1.234", "x"].map(parsePercent), [2893, 3100, 3100, 10, null, null, null, null]);
  assert.deepEqual(["1:52", "112.096", "30.3", "1:60", "x", ""].map(parseTime), [112_000, 112_096, 30_300, null, null, null]);
  assert.deepEqual([112_000, 112_096, 30_300, 5000].map(formatTime), ["1:52", "1:52.096", "0:30.3", "0:05"]);
});

test("files survive a round trip; damaged files are refused with the place that is wrong", () => {
  const w = addExample(fullTeam());
  assert.deepEqual(readWorkspace(JSON.stringify(w)), w);
  const broken = (change: (copy: Workspace) => void) => { const copy = structuredClone(w); change(copy); return () => readWorkspace(JSON.stringify(copy)); };
  assert.throws(() => readWorkspace("{"), WorkspaceFileError);
  assert.throws(() => readWorkspace("null"), WorkspaceFileError);
  assert.throws(broken((c) => { c.cards[0]!.awakening = 9; }), /cards\[0\]\.awakening: expected a whole number from 1 to 5/);
  assert.throws(broken((c) => { c.drafts.JP.slots.pop(); }), /drafts\.JP\.slots: expected 5 items/);
  assert.throws(broken((c) => { c.cards.push(c.cards[0]!); }), /same id twice/);
  assert.throws(broken((c) => { c.cards[0]!.base.visual = -1; }), /base\.visual/);
});
