import test from "node:test";
import assert from "node:assert/strict";
import { computeStat, snapshotRate } from "../src/engine/power.ts";
import { comboBonus, convertedNoteCount, gekisoComboBonus, gekisoSectionTotal, noteScore } from "../src/engine/score.ts";

// PUBLISHED = expected value printed by the source. RULE = follows from the stated rule only.
const song = { totalPower: 1_600_000, chartLevel: 25, convertedNoteCount: 523 };
const perfect = { weightTenths: 10, judgement: "PERFECT", comboBefore: 0 } as const;

test("PUBLISHED power: Soyo Technique, every line and the total", () => {
  const r = computeStat(45_662, { snapshot: 4000, typeLink: 2500, bandItems: 500, songAttribute: 1500, specialtyTag: 1500, leader: 9900 });
  assert.deepEqual(r.points, { snapshot: 18_264, typeLink: 11_415, bandItems: 2_283, songAttribute: 6_849, specialtyTag: 6_849, leader: 45_205 });
  assert.equal(r.total, 136_527);
});

test("PUBLISHED snapshot %: Limit Break stages 1-5 (max 31 / 40)", () => {
  const rates = [7333, 8000, 8667, 9333, 10_000];
  assert.deepEqual(rates.map((r) => snapshotRate(3100, r)), [2273, 2480, 2686, 2893, 3100]);
  // 29.33 / 32.00 / 34.66 / 37.33 / 40
  assert.deepEqual(rates.map((r) => snapshotRate(4000, r)), [2933, 3200, 3466, 3733, 4000]);
});

test("PUBLISHED converted note count: 498 full + 244 tenth = 523", () => {
  assert.equal(convertedNoteCount(498, 244), 523);
});

test("PUBLISHED note scores", () => {
  assert.equal(noteScore(song, perfect), 10_095);
  assert.equal(noteScore(song, { ...perfect, weightTenths: 1 }), 1_009);
  assert.equal(noteScore(song, { ...perfect, judgement: "JUST" }), 23_219);
  assert.equal(noteScore(song, { ...perfect, skillBonus: 13_000, comboBefore: 100 }), 25_541);
});

test("PUBLISHED opening beats add up to 90,275", () => {
  const at = (weightTenths: 1 | 10, comboBefore: number) => noteScore(song, { ...perfect, weightTenths, comboBefore });
  assert.equal(4 * at(10, 0) + 6 * at(1, 0) + 4 * at(10, 10) + 3 * at(1, 10), 90_275);
});

test("PUBLISHED combo tables", () => {
  assert.deepEqual([9, 10, 100, 200, 300, 400, 500, 900].map(comboBonus), [0, 100, 1000, 1500, 2000, 2500, 3000, 3000]);
  assert.deepEqual([9, 10, 100, 200, 300, 400, 900].map(gekisoComboBonus), [0, 100, 1000, 2000, 2500, 3000, 3000]);
});

test("RULE skill percentages add, then multiply by judgement (2.00 PERFECT, 1.36 GREAT)", () => {
  assert.equal(noteScore(song, { ...perfect, skillBonus: 10_000 }), Math.floor((5_280_000 * 2) / 523));
  assert.equal(noteScore(song, { ...perfect, judgement: "GREAT", skillBonus: 7_000 }), Math.floor((5_280_000 * 136) / 52_300));
});

test("RULE GEKISO first place, one type: section score + 250%", () => {
  assert.equal(gekisoSectionTotal(1_000_001, 1, 1), 1_000_001 + 2_500_002);
});
