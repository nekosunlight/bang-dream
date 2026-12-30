import test from "node:test";
import assert from "node:assert/strict";
import { memberBase, totalRankBonus } from "../src/engine/member-base.ts";
import { applyImport, deriveAll, levelCap } from "../src/services/catalog.ts";
import { linkProblems, toCatalog } from "../src/services/catalog-view.ts";
import { CATEGORIES, type CategoryName, type GameData } from "../src/services/game-data.ts";
import { HaneokaClient, SourceError } from "../src/services/haneoka-client.ts";
import { parseCategory } from "../src/services/haneoka.ts";
import { gather } from "../src/server/game-data-store.ts";
import { emptyGameData } from "../src/services/game-data.ts";
import { analyzeTeam } from "../src/services/team-analysis.ts";
import { readWorkspace } from "../src/services/workspace-file.ts";
import { emptyWorkspace, setCard, type Workspace } from "../src/services/workspace.ts";
import { chart, FakeSource, leaderEffect, member, sampleRecords, skill, snapshot, song } from "./support/fake-source.ts";

type Records = ReturnType<typeof sampleRecords>;
const NOW = Date.UTC(2026, 11, 31);
const five = <T>(make: (level: number) => T) => [1, 2, 3, 4, 5].map(make);
const parse = (name: CategoryName, ...records: Record<string, unknown>[]) => parseCategory(name, Object.fromEntries(records.map((record) => [String(record[{ members: "cardId", snapshots: "supportCardId", songs: "musicId" }[name as "members"]!] ?? record.id), record])));

function build(change: (records: Records) => void = () => {}): GameData {
  const records = sampleRecords({ members: 2, snapshots: 1, songs: 1 });
  change(records);
  return gather(emptyGameData(), Object.fromEntries(CATEGORIES.map(({ name, resource }) => [name, parseCategory(name, records[resource]!).items])));
}
const catalog = (change?: (records: Records) => void) => toCatalog("GLOBAL", build(change), NOW);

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

test("every sample category reads cleanly and its links hold", () => {
  const records = sampleRecords();
  for (const { name, resource } of CATEGORIES) assert.deepEqual(parseCategory(name, records[resource]!).problems, [], name);
  for (const problems of Object.values(linkProblems(build()))) assert.equal(problems.size, 0);
});

test("a card gets its band, Type, skills and skill types", () => {
  const [first] = catalog().cards;
  assert.deepEqual([first!.id, first!.character, first!.name, first!.band, first!.attribute, first!.rarity, first!.owned, first!.tags, first!.skillTypes], ["haneoka-GLOBAL-card-1", "Test Member 1", "Mock Card 1", "MyGO!!!!!", "Azure", "SSR", false, ["Tag 1"], ["LIFE", "LUCK"]]);
  assert.deepEqual(first!.catalog!.leader[2], [{ stats: "technique", basisPoints: 9900, target: { kind: "BAND", value: "MyGO!!!!!" } }]);
  assert.deepEqual(first!.catalog!.live, [null, null, null, null, null]); // has a LIFE condition
  assert.deepEqual(catalog().cards[1]!.catalog!.live[4], { effectType: 2004, basisPoints: 10_000, durationMs: 5000 });
});

test("BD cards use rarity 20 and the fourth level curve", () => {
  const [bd] = catalog((records) => { records.cards = { 1: member(1, { rarity: 20, memberCardLevelGroup: 4 }) }; }).cards;
  assert.equal(bd!.rarity, "BD");
});

test("Leader Skill targets: bands, Types and skill types", () => {
  const targets = (ids: number[]) => catalog((records) => { records["leader-skills"]!["1"] = skill("leaderSkillId", 1, "Any", five((l) => leaderEffect(l, 1000, 100, ids))); }).cards[0]!.catalog!.leader[0]!.map((one) => (one.target as { value: string }).value);
  assert.deepEqual([3, 4, 5, 6, 7].flatMap((id) => targets([id])), ["MyGO!!!!!", "Ave Mujica", "Mugendai MewType", "millsage", "Ikka Dumb Rock!"]);
  assert.deepEqual(targets([8, 9, 10, 11, 12]), ["Ruby", "Azure", "Jade", "Amber", "Violet"]);
  assert.deepEqual([48, 49, 50, 51, 52, 53].flatMap((id) => targets([id])), ["SIMPLE", "LIFE", "HIT", "LUCK", "COMBO", "JUST"]);
});

test("a Leader Skill part that cannot be read is reported, never dropped quietly", () => {
  const read = (type: number, ids: number[], over = {}) => catalog((records) => { records["leader-skills"]!["1"] = skill("leaderSkillId", 1, "Any", five((l) => leaderEffect(l, type, 100, ids, over))); }).cards[0]!.catalog!;
  for (const [result, reason] of [
    [read(1001, [3], { conditionGroup: 9 }), /conditionGroup 9/],
    [read(1001, [77]), /target 77 is not supported/],
    [read(1001, [3, 9]), /target 3, 9 is not supported/],
    [read(1501, []), /not in the registry/],
  ] as const) {
    assert.deepEqual(result.leader, [[], [], [], [], []]);
    assert.match(result.leaderUnsupported.join(), reason);
  }
});

test("records that do not look right are refused with a reason", () => {
  const { items, problems } = parse("members", member(1), member(2, { rarity: 9 }), member(3, { cardType: 6 }), member(4, { stat: { performance: 1 } }), member(5, { prefix: ["", ""] }));
  assert.equal(items.length, 1);
  assert.deepEqual(problems, ["Record 2: Rarity 9 is not known", "Record 3: Type 6 is not known", "Record 4: stat.technique is not a whole number", "Record 5: prefix has no text"]);
  assert.match(parseCategory("members", { 7: member(8) }).problems[0]!, /Record 7: cardId is 8/);
});

test("the same id twice is refused, and so are gaps and repeats in a level curve", () => {
  assert.deepEqual(parseCategory("snapshots", { 1: snapshot(1), "01": snapshot(1) }).problems, ["Record 01: id 1 appears twice"]);
  const row = (levelId: number, level: number) => ({ levelId, group: 1, level, performanceRate: 5000, technicRate: 5000, visualRate: 5000 });
  assert.deepEqual(parseCategory("member-levels", [row(7, 1), row(8, 2)]).problems, []);
  assert.match(parseCategory("member-levels", [row(1, 1), row(1, 2)]).problems.join(), /id 1 appears twice/);
  assert.match(parseCategory("member-levels", { 1: row(1, 1), 2: row(2, 3) }).problems.join(), /gap/);
  assert.match(parseCategory("member-levels", { 1: row(1, 1), 2: row(2, 1) }).problems.join(), /level 1 twice/);
});

test("links to records that are not there are found", () => {
  const bad = linkProblems(build((records) => {
    records.cards = { 1: member(1, { liveSkillId: 99 }), 2: member(2, { characterId: 77 }), 3: member(3, { memberCardLevelGroup: 1 }) };
    records["support-cards"] = { 1: snapshot(1, { supportCardLevelGroup: 9 }) };
  }));
  assert.deepEqual([...bad.members.values()], ["LIVE skill 99 is not known", "character 77 is not known", "level curve 1 has 70 levels, expected 90"]);
  assert.deepEqual([...bad.snapshots.values()], ["level curve 9 is missing"]);
});

test("songs: tenth notes reproduce the game's converted note count", () => {
  const [one] = catalog().songs;
  // Real counts of one song's four charts; the API gives converted counts of 110, 239, 456 and 638.
  assert.deepEqual(one!.charts.map((c) => Math.ceil((c.noteCount! * 10 - c.tenthNotes! * 9) / 10)), [110, 239, 456, 638]);
  const later = song(1, { publishedAt: [NOW + 86_400_000], difficulty: [{ ...chart(3, 725, 93, 4), difficultyEstimate: undefined }] });
  const [odd] = catalog((records) => { records.songs = { 1: later }; }).songs;
  assert.deepEqual([odd!.note, odd!.charts[0]!.tenthNotes], ["Not released until 2027-01-01.", null]);
});

test("an update keeps the player's progress and hand-typed cards", () => {
  const max = { performance: 31_214, technique: 39_641, visual: 30_277 };
  let w: Workspace = applyImport(emptyWorkspace(), catalog((records) => { records.cards!["1"] = member(1, { stat: max }); }), "v1");
  assert.equal(w.cards[0]!.base.technique, Math.floor(39_641 * 0.4));
  const manual = { ...w.cards[1]!, id: "mine", catalog: null };
  w = deriveAll({ ...w, cards: [{ ...w.cards[0]!, owned: true, level: 90, training: 5, awakening: 3 }, w.cards[1]!, manual], characterRanks: { GLOBAL: { "Test Member 1": 10 }, JP: {} }, totalCharacterRank: { GLOBAL: 100, JP: null } });
  assert.equal(w.cards[0]!.base.technique, 45_662);
  w = applyImport(w, catalog((records) => { records.cards = { 1: member(1, { stat: { performance: 1, technique: 100, visual: 1 } }), 3: member(3) }; }), "v2");
  assert.deepEqual(w.cards.map((c) => c.id), ["haneoka-GLOBAL-card-1", "haneoka-GLOBAL-card-2", "mine", "haneoka-GLOBAL-card-3"]);
  assert.deepEqual([w.cards[0]!.owned, w.cards[0]!.level, w.cards[0]!.base.technique], [true, 90, 100 + 10 + 5 + 45 + 30]);
  assert.deepEqual(readWorkspace(JSON.stringify(w)), w);
});

test("imported cards work in a team, and missing ranks are listed", () => {
  const w = applyImport(emptyWorkspace(), catalog(), "v1");
  const analysis = analyzeTeam(w, setCard(w.drafts.GLOBAL, 3, w.cards[0]!.id));
  assert.equal(analysis.power!.members.length, 1);
  assert.ok(analysis.gaps.includes("Character Rank is not set for Test Member 1") && analysis.gaps.includes("Total Character Rank is not set"));
});

// ───────── Client ─────────

const client = (source: FakeSource, over = {}) => new HaneokaClient("GLOBAL", { baseUrl: "http://test/api/v1", fetch: source.fetch, pauseMs: 0, ...over });
const status = (code: number, headers = {}) => () => new Response("", { status: code, headers });

test("client retries temporary failures and gives up after four tries", async () => {
  const source = new FakeSource();
  const retries: string[] = [];
  source.failures.bands = [status(429), status(503), () => Promise.reject(new TypeError("network"))];
  assert.equal(Object.keys((await client(source, { onRetry: (m: string) => retries.push(m) }).collection("bands")).records).length, 5);
  assert.deepEqual(retries, ["bands: Haneoka answered 429, trying again (2 of 4)", "bands: Haneoka answered 503, trying again (3 of 4)", "bands: Haneoka could not be reached, trying again (4 of 4)"]);
  source.failures.bands = Array(4).fill(status(500));
  await assert.rejects(client(source).collection("bands"), (error) => error instanceof SourceError && /answered 500 for bands, after 4 tries/.test(error.message));
});

test("client does not retry a refusal, and times out a silent server", async () => {
  const source = new FakeSource();
  source.failures.bands = [status(403)];
  await assert.rejects(client(source).collection("bands"), /answered 403/);
  assert.equal(source.requests.length, 1);
  const silent: typeof fetch = (_url, init) => new Promise((_, reject) => init!.signal!.addEventListener("abort", () => reject(init!.signal!.reason)));
  // AbortSignal.timeout does not keep Node running, so something else must.
  const alive = setInterval(() => {}, 1000);
  await assert.rejects(client(source, { fetch: silent, timeoutMs: 20 }).collection("bands"), /did not answer within 0.02 seconds/).finally(() => clearInterval(alive));
});

test("client names the records the source holds back, and only those", async () => {
  const source = new FakeSource();
  source.unpublished = { "support-cards": [13], songs: [100_003, 100_007] };
  const ids = (resource: string) => Object.keys(source.records[resource]!).map(Number);
  assert.deepEqual(await client(source).withheld("support-cards", ids("support-cards"), 1), [13]);
  assert.deepEqual(await client(source).withheld("songs", ids("songs"), 2), [100_003, 100_007]);
  source.unpublished = {};
  assert.deepEqual(await client(source).withheld("support-cards", ids("support-cards"), 1), []);
});
