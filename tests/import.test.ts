// Records below have the exact shape of the live API (read 2026-12-31) but made-up names and
// values, because game data must not be stored in this repository.
import test from "node:test";
import assert from "node:assert/strict";
import { memberBase, totalRankBonus } from "../src/engine/member-base.ts";
import { applyImport, deriveAll, levelCap } from "../src/services/catalog.ts";
import { convertHaneoka, type HaneokaData } from "../src/services/haneoka.ts";
import { downloadHaneoka } from "../src/services/haneoka-client.ts";
import { analyzeTeam } from "../src/services/team-analysis.ts";
import { readWorkspace } from "../src/services/workspace-file.ts";
import { emptyWorkspace, setCard, type Workspace } from "../src/services/workspace.ts";

const NOW = Date.UTC(2026, 11, 31);
const text = (value: string) => [`${value} JP`, value, "", "", ""];

const effect = (level: number, effectType: number, effectValue: number, targetIds: number[], over: object = {}) => ({
  activationTimeSecond: 5, conditionGroup: 0, cumulativeConditionId: 0, effectId: 1, effectLimitCount: 0, effectType, effectValue, executeLimitCount: 0,
  executeLimitResetConditionGroup: 0, level, maxEffectValue: 0, releaseConditionGroup: 0, raw: { _skillTargetIDs: targetIds }, ...(targetIds.length ? { targetIds } : {}), ...over,
});
/** Leader rows lack the duration, cap and release columns. */
const leaderEffect = (level: number, effectType: number, effectValue: number, targetIds: number[], over: object = {}) => {
  const { activationTimeSecond, effectLimitCount, maxEffectValue, releaseConditionGroup, ...rest } = effect(level, effectType, effectValue, targetIds, over);
  return rest;
};
const five = <T>(make: (level: number) => T) => [1, 2, 3, 4, 5].map(make);

const card = (cardId: number, over: object = {}) => ({
  cardId, cardName: text(`Member ${cardId}`), prefix: text(`Card ${cardId}`), cardType: 1, characterId: cardId, rarity: 4, memberCardLevelGroup: 3, bestMusicTagIds: [2],
  releasedAt: [Date.UTC(2026, 0, 1), null, null, null, null], stat: { performance: 31_214, technique: 39_641, visual: 30_277 },
  resolvedSkills: {
    live: { skillName: text("Score UP (PERFECT)"), effects: five((level) => effect(level, 2004, 5000 + level * 1000, [41, 46])) },
    leader: { skillName: text("Test Band 1 Technique UP"), effects: five((level) => leaderEffect(level, 1001, level * 3300, [3])) },
    gekisou: { gekisouMissionTypeName: "JustCount" },
  }, ...over,
});
const withLeader = (cardId: number, name: string, effects: object[]) => {
  const base = card(cardId);
  return { ...base, resolvedSkills: { ...base.resolvedSkills, leader: { skillName: text(name), effects } } };
};
const levels = (groups: Record<number, number>) =>
  Object.entries(groups).flatMap(([group, length]) => Array.from({ length }, (_, i) => {
    const rate = Math.min(10_000, 4000 + Math.ceil((6000 * i) / (length - 1)));
    return { group: Number(group), level: i + 1, performanceRate: rate, technicRate: rate, visualRate: rate };
  })).reverse(); // the API is not sorted
const chart = (difficulty: number, noteCount: number, ticks: number, traces: number) => ({
  difficulty, noteCount, playLevel: 24, displayLevel: 24.5, difficultyEstimate: { quality: { canonicalJudgedCount: noteCount, generatedScoreTicks: ticks, traceCheckCount: traces } },
});

const data = (over: Partial<HaneokaData> = {}): HaneokaData => ({
  bands: [{ bandId: 1, bandName: text("Test Band 1") }, { bandId: 2, bandName: text("Test Band 2") }],
  characters: Array.from({ length: 9 }, (_, i) => ({ characterId: i + 1, bandId: i < 5 ? 1 : 2 })),
  cards: [card(1)],
  supportCards: [{ supportCardId: 7, prefix: text("Snapshot 7"), cardType: 3, supportCardLevelGroup: 3, releasedAt: [null], stat: { performance: 3100, technique: 4000, visual: 3100 } }],
  songs: [{ musicId: 100, musicTitle: text("Song 100"), bandId: 1, musicType: 3, musicSound: { durationMs: 112_096 }, publishedAt: [NOW + 86_400_000], raw: { _bestMusicTagIDs: [2] }, difficulty: [chart(0, 209, 110, 0), chart(3, 725, 93, 4)] }],
  memberLevels: levels({ 1: 70, 2: 80, 3: 90, 4: 90 }),
  supportLevels: levels({ 3: 90 }),
  ...over,
});
const convert = (over?: Partial<HaneokaData>) => convertHaneoka("GLOBAL", data(over), NOW);

test("PUBLISHED base: Soyo at full Training, Awakening 3, rank 10, total rank 100", () => {
  const max = { performance: 31_214, technique: 39_641, visual: 30_277 };
  const base = memberBase({ max, levelRate: 10_000, training: 5, awakening: 3, characterRank: 10, totalCharacterRank: 100 });
  assert.equal(base.performance, 35_970);
  assert.equal(base.technique, 45_662);
  // The guide gives 34,891: the game loses one point to single-precision rounding here.
  assert.equal(base.visual, 34_891 + 1);
});

test("PUBLISHED base: Technique at Lv.80, Training 4, Awakening 3 is 41,951 before ranks", () => {
  const max = { performance: 0, technique: 39_641, visual: 0 };
  assert.equal(memberBase({ max, levelRate: 9333, training: 4, awakening: 3, characterRank: 1, totalCharacterRank: 0 }).technique, 41_951);
});

test("total rank tiers and input checks", () => {
  assert.deepEqual([0, 34, 35, 45, 55, 70, 85, 100, 149, 150, 200, 299, 300, 400].map(totalRankBonus), [0, 0, 5, 10, 15, 20, 25, 30, 30, 35, 40, 40, 45, 50]);
  const input = { max: { performance: 1, technique: 1, visual: 1 }, levelRate: 1, training: 1, awakening: 1, characterRank: 1, totalCharacterRank: 0 };
  for (const bad of [{ training: 6 }, { awakening: 0 }, { characterRank: 0 }, { levelRate: -1 }]) assert.throws(() => memberBase({ ...input, ...bad }));
  assert.deepEqual([1, 2, 5].map((training) => levelCap("SSR", training)), [50, 60, 90]);
});

test("a card is converted with its skills at every level", () => {
  const { cards: [first], skipped } = convert();
  assert.deepEqual(skipped, []);
  assert.deepEqual([first!.character, first!.name, first!.band, first!.attribute, first!.rarity, first!.owned, first!.tags, first!.skillTypes], ["Member 1", "Card 1", "Test Band 1", "Ruby", "SSR", false, ["Tag 2"], ["JUST"]]);
  assert.deepEqual(first!.catalog!.live[4], { effectType: 2004, basisPoints: 10_000, durationMs: 5000 });
  assert.deepEqual(first!.catalog!.leader[2], [{ stats: "technique", basisPoints: 9900, target: { kind: "BAND", value: "Test Band 1" } }]);
});

test("Leader Skill targets: Types, every Type but one, and skill types", () => {
  const targets = (name: string, ids: number[]) => convert({ cards: [withLeader(1, name, five((level) => leaderEffect(level, 1000, 100, ids)))] }).cards[0]!.catalog!;
  assert.deepEqual(targets("Azure Visual UP", [9]).leader[0]!.map((e) => e.target), [{ kind: "ATTRIBUTE", value: "Azure" }]);
  assert.deepEqual(targets("Other Than Jade UP", [8, 9, 11, 12]).leader[0]!.map((e) => (e.target as { value: string }).value), ["Ruby", "Azure", "Amber", "Violet"]);
  assert.deepEqual(targets("COMBO Type GEKISO Skill UP", [52]).leader[0]!.map((e) => e.target), [{ kind: "SKILL_TYPE", value: "COMBO" }]);
});

test("a Leader Skill part that cannot be read is reported, never dropped quietly", () => {
  const catalog = (name: string, over: object, ids = [3], type = 1001) => convert({ cards: [withLeader(1, name, five((level) => leaderEffect(level, type, 100, ids, over)))] }).cards[0]!.catalog!;
  for (const [result, reason] of [
    [catalog("Test Band 1 UP", { conditionGroup: 9 }), /conditionGroup 9/],
    [catalog("Mystery UP", {}, [77]), /target 77 is not known/],
    [catalog("Test Band 2 UP", {}, [3]), /target 3 is not known/], // id and name disagree
    [catalog("Test Band 1 & Azure UP", {}, [3, 9]), /mixed targets/],
    [catalog("Test Band 1 UP", {}, [3], 99_999), /not in the registry/],
  ] as const) {
    assert.deepEqual(result.leader, [[], [], [], [], []]);
    assert.match(result.leaderUnsupported.join(), reason);
  }
});

test("a LIVE skill with a condition or several effects has no value, but the card stays", () => {
  const base = card(1);
  const live = (effects: object[]) => convert({ cards: [{ ...base, resolvedSkills: { ...base.resolvedSkills, live: { skillName: text("Odd skill"), effects } } }] }).cards[0]!.catalog!;
  assert.deepEqual(live(five((level) => effect(level, 2000, 7000, [], { conditionGroup: 22 }))).live, [null, null, null, null, null]);
  assert.equal(live([effect(1, 2000, 7000, []), effect(1, 3001, 200, [])]).live[0], null);
  assert.equal(live([effect(1, 2000, 7000, [])]).liveName, "Odd skill");
});

test("records that do not look right are skipped with a reason", () => {
  const { cards, skipped } = convert({ cards: [card(1), card(2, { rarity: 9 }), card(3, { cardType: 6 }), card(4, { memberCardLevelGroup: 1 }), card(5, { stat: { performance: 1 } }), card(99), null] });
  assert.equal(cards.length, 1);
  assert.equal(skipped.length, 6);
  assert.match(skipped.join("\n"), /Card 2: Rarity 9 is not known[^]*Card 3: Type 6[^]*Card 4: level table has 70 levels, expected 90[^]*Card 5: stat\.technique[^]*Card 99: band of character 99/);
});

test("songs: tenth notes reproduce the game's converted note count", () => {
  const [song] = convert().songs;
  // Real counts of one song's Easy and Expert charts; the API gives converted counts of 110 and 638.
  assert.deepEqual(song!.charts.map((c) => Math.ceil((c.noteCount! * 10 - c.tenthNotes! * 9) / 10)), [110, 638]);
  assert.deepEqual([song!.attribute, song!.lengthMs, song!.note], ["Jade", 112_096, "Not released until 2027-01-01."]);
  const broken = convert({ songs: [{ ...(data().songs[0] as object), difficulty: [{ difficulty: 3, noteCount: 725, playLevel: 24 }] }] });
  assert.equal(broken.songs[0]!.charts[0]!.tenthNotes, null);
});

test("a level table with a hole stops the import", () => {
  assert.throws(() => convert({ memberLevels: levels({ 3: 90 }).filter((row) => row.level !== 40) }), /missing a level|missing level/);
});

test("importing again keeps the player's progress and hand-typed cards", () => {
  let w: Workspace = applyImport(emptyWorkspace(), convert({ cards: [card(1), card(2)] }), "2026-12-31T00:00:00Z");
  assert.equal(w.cards[0]!.base.technique, Math.floor(39_641 * 0.4));
  const manual = { ...w.cards[1]!, id: "mine", catalog: null };
  w = deriveAll({ ...w, cards: [{ ...w.cards[0]!, owned: true, level: 90, training: 5, awakening: 3 }, w.cards[1]!, manual], characterRanks: { GLOBAL: { "Member 1": 10 }, JP: {} }, totalCharacterRank: { GLOBAL: 100, JP: null } });
  assert.equal(w.cards[0]!.base.technique, 45_662);
  w = applyImport(w, convert({ cards: [card(1, { stat: { performance: 1, technique: 100, visual: 1 } }), card(3)] }), "2027-01-01T00:00:00Z");
  assert.deepEqual(w.cards.map((c) => c.id), ["haneoka-GLOBAL-card-1", "haneoka-GLOBAL-card-2", "mine", "haneoka-GLOBAL-card-3"]);
  assert.deepEqual([w.cards[0]!.owned, w.cards[0]!.level, w.cards[0]!.base.technique], [true, 90, 100 + 10 + 5 + 45 + 30]);
  assert.deepEqual(readWorkspace(JSON.stringify(w)), w);
});

test("imported cards work in a team, and missing ranks are listed", () => {
  const w = applyImport(emptyWorkspace(), convert(), "2026-12-31T00:00:00Z");
  const analysis = analyzeTeam(w, setCard(w.drafts.GLOBAL, 3, w.cards[0]!.id));
  assert.equal(analysis.power!.members.length, 1);
  assert.ok(analysis.gaps.includes("Character Rank is not set for Member 1") && analysis.gaps.includes("Total Character Rank is not set"));
});

test("download follows pages, retries when asked to slow down, and notices missing records", async () => {
  const calls: string[] = [];
  let limited = false;
  const fake = (missing = false): typeof fetch => async (input) => {
    const url = new URL(String(input));
    calls.push(url.pathname + url.search);
    if (url.pathname.endsWith("/bands") && !limited) { limited = true; return new Response("", { status: 429 }); }
    if (!url.pathname.endsWith("/cards")) return Response.json({ items: [], total: 0, nextCursor: null });
    return url.searchParams.get("cursor") ? Response.json({ items: missing ? [] : [{ value: "b" }], total: 2, nextCursor: null }) : Response.json({ items: [{ value: "a" }], total: 2, nextCursor: "next" });
  };
  const options = { baseUrl: "http://test/api/v1", pauseMs: 0 };
  const result = await downloadHaneoka("JP", { ...options, fetch: fake() });
  assert.deepEqual(result.cards, ["a", "b"]);
  assert.ok(calls.includes("/api/v1/cards?server=jp&limit=100&cursor=next"));
  await assert.rejects(downloadHaneoka("GLOBAL", { ...options, fetch: fake(true) }), /got 1 of 2/);
  await assert.rejects(downloadHaneoka("GLOBAL", { ...options, fetch: async () => new Response("", { status: 404 }) }), /answered 404/);
});
