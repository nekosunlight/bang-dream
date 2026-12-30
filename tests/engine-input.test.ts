import test from "node:test";
import assert from "node:assert/strict";
import { bonusPoints, computeStat, snapshotRate } from "../src/engine/power.ts";
import { comboBonus, convertedNoteCount, gekisoComboBonus, gekisoSectionTotal, noteScore, type Judgement, type NoteEvent, type SongScale } from "../src/engine/score.ts";
import { EngineInputError } from "../src/engine/validate.ts";

const song: SongScale = { totalPower: 1_600_000, chartLevel: 25, convertedNoteCount: 523 };
const note: NoteEvent = { weightTenths: 10, judgement: "PERFECT", comboBefore: 0 };
const none = { snapshot: 0, typeLink: 0, bandItems: 0, songAttribute: 0, specialtyTag: 0, leader: 0 };
const BAD = [-1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1, null, undefined, "5"] as never[];

const rejects = (field: string, run: () => unknown) =>
  assert.throws(run, (error) => error instanceof EngineInputError && error.field === field);

test("combo boundaries", () => {
  assert.deepEqual([0, 9, 10, 99, 100, 109, 110, 499, 500, 501].map(comboBonus), [0, 0, 100, 900, 1000, 1000, 1050, 2950, 3000, 3000]);
});

test("GEKISO combo boundaries", () => {
  assert.deepEqual([0, 9, 10, 199, 200, 209, 210, 399, 400, 401].map(gekisoComboBonus), [0, 0, 100, 1900, 2000, 2000, 2050, 2950, 3000, 3000]);
});

test("every judgement type", () => {
  const score = (judgement: Judgement) => noteScore(song, { ...note, judgement });
  assert.deepEqual(
    (["JUST", "PERFECT", "GREAT", "GOOD", "BAD", "MISS"] as const).map(score),
    [23_219, 10_095, 8_076, 5_047, 0, 0], // floor(5,280,000 x factor / 523)
  );
});

test("combo, GEKISO combo, skill and RUSH multiply together and floor once", () => {
  const all = noteScore(song, { ...note, comboBefore: 500, gekisoComboBefore: 400, skillBonus: 10_000, inRush: true });
  assert.equal(all, Number((5_280_000n * 13n * 13n * 2n * 11n) / (523n * 1000n)));
});

test("noteScore refuses a zero converted note count", () => {
  assert.equal(convertedNoteCount(0, 0), 0);
  rejects("convertedNoteCount", () => noteScore({ ...song, convertedNoteCount: 0 }, note));
});

test("power functions refuse bad numbers", () => {
  for (const bad of BAD) {
    rejects("base", () => bonusPoints(bad, 100));
    rejects("basisPoints", () => bonusPoints(100, bad));
    rejects("base", () => computeStat(bad, none));
    for (const key of Object.keys(none)) rejects(key, () => computeStat(100, { ...none, [key]: bad }));
    rejects("maxBasisPoints", () => snapshotRate(bad, 10_000));
    rejects("levelRate", () => snapshotRate(4000, bad));
  }
});

test("score functions refuse bad numbers", () => {
  for (const bad of BAD) {
    rejects("totalPower", () => noteScore({ ...song, totalPower: bad }, note));
    rejects("chartLevel", () => noteScore({ ...song, chartLevel: bad }, note));
    rejects("convertedNoteCount", () => noteScore({ ...song, convertedNoteCount: bad }, note));
    rejects("comboBefore", () => noteScore(song, { ...note, comboBefore: bad }));
    rejects("combo", () => comboBonus(bad));
    rejects("gekisoCombo", () => gekisoComboBonus(bad));
    rejects("fullNotes", () => convertedNoteCount(bad, 0));
    rejects("tenthNotes", () => convertedNoteCount(0, bad));
    rejects("sectionScore", () => gekisoSectionTotal(bad, 1, 1));
    if (bad === undefined) continue; // left out = does not apply
    rejects("gekisoComboBefore", () => noteScore(song, { ...note, gekisoComboBefore: bad }));
    rejects("skillBonus", () => noteScore(song, { ...note, skillBonus: bad }));
  }
  rejects("chartLevel", () => noteScore({ ...song, chartLevel: 0 }, note));
  rejects("weightTenths", () => noteScore(song, { ...note, weightTenths: 5 as never }));
  for (const name of ["OK", "toString", undefined]) rejects("judgement", () => noteScore(song, { ...note, judgement: name as never }));
  for (const [types, place] of [[0, 1], [4, 1], [1, 0], [1, 6]]) rejects("placement", () => gekisoSectionTotal(1, types as never, place as never));
});

test("an unknown (null) skill bonus is not read as zero, but a confirmed zero is accepted", () => {
  rejects("skillBonus", () => noteScore(song, { ...note, skillBonus: null as never }));
  assert.equal(noteScore(song, { ...note, skillBonus: 0 }), 10_095);
});

test("large values stay exact or throw", () => {
  // 9007199254740991 x 9999 / 10000 = 9006298534815516.9..., beyond what float maths can floor reliably.
  assert.equal(bonusPoints(Number.MAX_SAFE_INTEGER, 9_999), 9_006_298_534_815_516);
  rejects("total", () => computeStat(Number.MAX_SAFE_INTEGER, { ...none, leader: 1 }));
  rejects("noteScore", () => noteScore({ totalPower: Number.MAX_SAFE_INTEGER, chartLevel: 25, convertedNoteCount: 1 }, note));
  rejects("sectionTotal", () => gekisoSectionTotal(Number.MAX_SAFE_INTEGER, 1, 1));
  assert.equal(noteScore({ totalPower: 1_000_000_000_000, chartLevel: 5, convertedNoteCount: 7 }, note), 428_571_428_571);
});
