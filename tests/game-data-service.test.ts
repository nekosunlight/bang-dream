// Initialization against a real SQLite file through Prisma, with a stand-in for the source.
import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { hostname } from "node:os";
import { openDatabase, databaseUrl } from "../src/server/database.ts";
import { GameDataService } from "../src/server/game-data-service.ts";
import { readGameData } from "../src/server/game-data-store.ts";
import { runDueWork, syncHours } from "../src/server/game-data.ts";
import { CATEGORIES } from "../src/services/game-data.ts";
import { parseCategory } from "../src/services/haneoka.ts";
import { createDatabaseFile } from "./support/database.ts";
import { chart, FakeSource, member, snapshot, song } from "./support/fake-source.ts";

async function setup(t: TestContext) {
  const file = createDatabaseFile();
  const db = await openDatabase(file.url);
  const source = new FakeSource();
  const clock = { now: new Date("2026-12-31T00:00:00Z") };
  const make = (database = db) => new GameDataService(database, { source: { baseUrl: "http://test/api/v1", fetch: source.fetch, pauseMs: 0 }, now: () => clock.now });
  t.after(async () => { await db.$disconnect(); file.remove(); });
  return { db, url: file.url, source, clock, make, service: make() };
}
const category = async (service: GameDataService, name: string) => (await service.report("GLOBAL")).categories.find((one) => one.name === name)!;
const fail = (code: number, times = 4) => Array.from({ length: times }, () => () => new Response("", { status: code }));
const gameRows = async (db: Awaited<ReturnType<typeof openDatabase>>) => ({
  bands: await db.band.count(), characters: await db.character.count(), skills: await db.skill.count(), effects: await db.skillEffect.count(), members: await db.memberCard.count(), snapshots: await db.snapshotCard.count(),
  songs: await db.song.count(), charts: await db.songChart.count(), sections: await db.songSection.count(), rates: await db.levelRate.count(), records: await db.importRecord.count(),
});

test("first import fills every category and ends READY", async (t) => {
  const { db, source, service } = await setup(t);
  assert.equal((await service.report("GLOBAL")).status, "NOT_INITIALIZED");
  await service.initialize("GLOBAL");
  const report = await service.report("GLOBAL");
  assert.deepEqual([report.status, report.error, report.currentCategory], ["READY", null, null]);
  for (const one of report.categories) assert.deepEqual([one.retrieved, one.imported, one.failed], [one.expected, one.expected, 0], one.name);
  assert.ok(report.lastSuccessAt && report.dataUpdatedAt && report.sourceVersion);
  assert.deepEqual(await gameRows(db), { bands: 5, characters: 25, skills: 13, effects: 65, members: 12, snapshots: 12, songs: 6, charts: 24, sections: 18, rates: 570, records: 80 });
  // What comes back out of the database is exactly what was read from the source.
  const stored = await readGameData(db, "GLOBAL");
  assert.deepEqual(stored.members, parseCategory("members", source.records.cards!).items);
  assert.deepEqual(stored.snapshots, parseCategory("snapshots", source.records["support-cards"]!).items);
  assert.deepEqual(stored.songs, parseCategory("songs", source.records.songs!).items);
  assert.deepEqual(stored.skills.filter((skill) => skill.kind === "LEADER"), parseCategory("leader-skills", source.records["leader-skills"]!).items);
  assert.deepEqual(stored.memberLevels, parseCategory("member-levels", source.records["progression/views/member-card-levels"]!).items);
  assert.equal(await db.memberCard.count({ where: { source: { name: "haneoka-api", region: "GLOBAL" } } }), 12);
});

test("initializing again does nothing, and an unchanged update downloads nothing", async (t) => {
  const { db, source, service, clock } = await setup(t);
  await service.initialize("GLOBAL");
  const [rows, before] = [await gameRows(db), await service.report("GLOBAL")];
  source.requests = [];
  await service.initialize("GLOBAL");
  assert.equal(source.requests.length, 0);
  clock.now = new Date("2027-01-01T00:00:00Z");
  await service.update("GLOBAL");
  assert.deepEqual(source.requests, CATEGORIES.map(({ resource }) => `HEAD ${resource}`));
  const after = await service.report("GLOBAL");
  assert.deepEqual([after.status, after.dataUpdatedAt, after.lastCheckedAt], ["READY", before.dataUpdatedAt, "2027-01-01T00:00:00.000Z"]);
  assert.deepEqual(await gameRows(db), rows);
});

test("a record the source has not published is named, and does not block READY", async (t) => {
  const { source, service } = await setup(t);
  source.unpublished = { "support-cards": [13], songs: [100_005] };
  await service.initialize("GLOBAL");
  assert.equal((await service.report("GLOBAL")).status, "READY");
  const { expected, retrieved, imported, failed, withheld } = await category(service, "snapshots");
  assert.deepEqual([expected, retrieved, imported, failed, withheld], [13, 12, 12, 0, [13]]);
  assert.deepEqual((await category(service, "songs")).withheld, [100_005]);
});

test("a missing record without an explanation is PARTIAL, and a later update completes it", async (t) => {
  const { source, service } = await setup(t);
  source.vanished = { "support-cards": 1 };
  await service.initialize("GLOBAL");
  const report = await service.report("GLOBAL");
  assert.deepEqual([report.status, report.lastSuccessAt], ["PARTIAL", null]);
  const snapshots = await category(service, "snapshots");
  assert.deepEqual([snapshots.expected, snapshots.retrieved, snapshots.failed], [13, 12, 1]);
  assert.match(snapshots.problems[0]!, /1 of 13 records did not arrive/);
  source.vanished = {};
  source.records["support-cards"]!["13"] = snapshot(13);
  source.requests = [];
  await service.update("GLOBAL");
  assert.equal((await service.report("GLOBAL")).status, "READY");
  assert.ok(!source.requests.includes("GET cards")); // only the incomplete category was downloaded
});

test("invalid records are reported and left out; the rest is saved as PARTIAL", async (t) => {
  const { db, source, service } = await setup(t);
  source.records.cards!["2"] = member(2, { rarity: 9 });
  source.records.cards!["3"] = member(3, { liveSkillId: 99 });
  await service.initialize("GLOBAL");
  assert.equal((await service.report("GLOBAL")).status, "PARTIAL");
  const members = await category(service, "members");
  assert.deepEqual([members.retrieved, members.imported, members.failed], [12, 10, 2]);
  assert.deepEqual(members.problems, ["Record 2: Rarity 9 is not known", "Record 3: LIVE skill 99 is not known"]);
  assert.equal(await db.memberCard.count(), 10);
});

test("the same id twice is refused", async (t) => {
  const { source, service } = await setup(t);
  source.records.cards!["01"] = member(1);
  await service.initialize("GLOBAL");
  assert.equal((await service.report("GLOBAL")).status, "PARTIAL");
  assert.match((await category(service, "members")).problems.join(), /id 1 appears twice/);
});

test("temporary network failures are retried and logged", async (t) => {
  const { source, service } = await setup(t);
  source.failures.cards = [...fail(503, 1), () => Promise.reject(new TypeError("fetch failed"))];
  await service.initialize("GLOBAL");
  const report = await service.report("GLOBAL");
  assert.equal(report.status, "READY");
  assert.equal(report.logs.filter((entry) => entry.level === "warning" && entry.category === "members" && /trying again/.test(entry.message)).length, 2);
});

test("when a category cannot be downloaded nothing is saved, and a retry recovers", async (t) => {
  const { db, source, service } = await setup(t);
  source.failures.songs = fail(500);
  await service.initialize("GLOBAL");
  const report = await service.report("GLOBAL");
  assert.deepEqual([report.status, report.dataUpdatedAt], ["FAILED", null]);
  assert.match(report.error!, /answered 500 for songs, after 4 tries/);
  assert.ok(Object.values(await gameRows(db)).every((count) => count === 0));
  await service.update("GLOBAL"); // what the Try again button calls
  assert.deepEqual([(await service.report("GLOBAL")).status, (await service.report("GLOBAL")).error], ["READY", null]);
});

test("a failure while saving rolls everything back and hides internal details", async (t) => {
  const { db, service } = await setup(t);
  t.mock.method(console, "error", () => {});
  await db.$executeRawUnsafe(`CREATE TRIGGER broken BEFORE INSERT ON "Song" WHEN NEW.gameId = 100012 BEGIN SELECT RAISE(ABORT, 'secret detail'); END`);
  await service.initialize("GLOBAL");
  const report = await service.report("GLOBAL");
  assert.equal(report.status, "FAILED");
  assert.doesNotMatch(JSON.stringify(report), /secret detail/);
  assert.ok(Object.values(await gameRows(db)).every((count) => count === 0));
  assert.equal(await db.dataSource.count(), 0);
  await db.$executeRawUnsafe(`DROP TRIGGER broken`);
  await service.update("GLOBAL");
  assert.equal((await service.report("GLOBAL")).status, "READY");
});

test("a failed update keeps the old data and its READY status", async (t) => {
  const { db, source, service } = await setup(t);
  await service.initialize("GLOBAL");
  const [rows, before] = [await gameRows(db), await service.report("GLOBAL")];
  source.records.cards!["1"] = member(1, { prefix: ["x", "Renamed"] });
  source.failures.cards = [() => new Response(null, { headers: { etag: "new" } }), ...fail(502)];
  await service.update("GLOBAL");
  const after = await service.report("GLOBAL");
  assert.deepEqual([after.status, after.dataUpdatedAt, after.lastSuccessAt], ["READY", before.dataUpdatedAt, before.lastSuccessAt]);
  assert.match(after.error!, /answered 502/);
  assert.deepEqual(await gameRows(db), rows);
});

test("an update writes only what changed, in place", async (t) => {
  const { db, source, service, clock } = await setup(t);
  await service.initialize("GLOBAL");
  const ids = new Map((await db.memberCard.findMany()).map((card) => [card.gameId, card]));
  const chartId = (await db.songChart.findFirstOrThrow({ where: { song: { gameId: 100_002 }, difficulty: "Expert" } })).id;
  clock.now = new Date("2027-01-02T00:00:00Z");
  source.records.cards!["1"] = member(1, { prefix: ["x", "Renamed"] });
  source.records.cards!["13"] = member(13);
  source.records.songs!["100002"] = song(100_002, { difficulty: [chart(3, 800, 93, 4)] });
  await service.update("GLOBAL");
  const cards = await db.memberCard.findMany({ orderBy: { gameId: "asc" } });
  assert.equal(cards.length, 13);
  assert.deepEqual([cards[0]!.id, cards[0]!.name], [ids.get(1)!.id, "Renamed"]);
  assert.deepEqual(cards[1], ids.get(2)); // untouched, including updatedAt
  const updated = await db.songChart.findUniqueOrThrow({ where: { id: chartId } });
  assert.deepEqual([updated.noteCount, updated.convertedNoteCount], [800, 713]);
  assert.equal((await service.report("GLOBAL")).dataUpdatedAt, "2027-01-02T00:00:00.000Z");
});

test("simultaneous requests run one import, in one process and across two", async (t) => {
  const { db, url, source, make, service } = await setup(t);
  source.delayMs = 2;
  const other = await openDatabase(url);
  t.after(() => other.$disconnect());
  await Promise.all([service.initialize("GLOBAL"), service.initialize("GLOBAL"), service.update("GLOBAL"), make(other).initialize("GLOBAL"), make().initialize("GLOBAL")]);
  while ((await service.report("GLOBAL")).status === "INITIALIZING") await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(source.requests.filter((request) => request === "GET cards").length, 1);
  assert.equal((await service.report("GLOBAL")).status, "READY");
  assert.equal(await db.memberCard.count(), 12);
  assert.equal(await db.dataSource.count(), 1);
});

test("a lock left by a stopped server is taken over; a live one is respected", async (t) => {
  const { db, source, service, clock } = await setup(t);
  const hold = (runId: string, lockedUntil: Date) => db.gameDataState.upsert({ where: { region: "GLOBAL" }, create: { region: "GLOBAL", status: "INITIALIZING", runId, lockedUntil }, update: { runId, lockedUntil } });
  const later = new Date(clock.now.getTime() + 60_000);
  await hold(`another-computer/1/x`, later);
  await service.initialize("GLOBAL");
  assert.equal(source.requests.length, 0);
  await hold(`${hostname()}/99999999/x`, later); // no such process
  await service.initialize("GLOBAL");
  assert.equal((await service.report("GLOBAL")).status, "READY");
});

test("an expired lock from elsewhere is taken over", async (t) => {
  const { db, service, clock } = await setup(t);
  await db.gameDataState.create({ data: { region: "GLOBAL", status: "INITIALIZING", runId: "another-computer/1/x", lockedUntil: new Date(clock.now.getTime() - 1) } });
  await service.initialize("GLOBAL");
  assert.equal((await service.report("GLOBAL")).status, "READY");
});

test("collections and saved teams in the database are never touched", async (t) => {
  const { db, source, service } = await setup(t);
  await service.initialize("GLOBAL");
  const cards = await db.memberCard.findMany({ orderBy: { gameId: "asc" } });
  await db.userCollection.create({ data: { id: "c", name: "Mine", region: "GLOBAL", bandItemLevels: { 1: [10] } } });
  await db.userMemberCard.create({ data: { id: "m", region: "GLOBAL", collectionId: "c", cardId: cards[0]!.id, level: 80, awakeningStage: 4 } });
  await db.savedTeam.create({ data: { id: "team", collectionId: "c", name: "Best", slots: { create: { position: 3, memberId: "m" } } } });
  const player = async () => [await db.userCollection.findMany(), await db.userMemberCard.findMany(), await db.savedTeam.findMany({ include: { slots: true } })];
  const before = await player();
  source.records.cards = { 1: member(1, { prefix: ["x", "Renamed"] }), 2: member(2) }; // the rest disappeared
  await service.update("GLOBAL");
  assert.deepEqual(await player(), before);
  assert.equal(await db.memberCard.count(), 12); // nothing is deleted
});

test("Global and JP are imported separately", async (t) => {
  const { db, service } = await setup(t);
  await service.initialize("JP");
  assert.deepEqual([(await service.report("JP")).status, (await service.report("GLOBAL")).status], ["READY", "NOT_INITIALIZED"]);
  await service.initialize("GLOBAL");
  assert.equal(await db.memberCard.count(), 24);
});

test("background work: Global first, then only regions that are due", async (t) => {
  const { source, service, clock } = await setup(t);
  await runDueWork(service, 24, clock.now.getTime());
  assert.deepEqual([(await service.report("GLOBAL")).status, (await service.report("JP")).status], ["READY", "NOT_INITIALIZED"]);
  source.requests = [];
  await runDueWork(service, 24, clock.now.getTime() + 23 * 3_600_000);
  await runDueWork(service, 0, clock.now.getTime() + 999 * 3_600_000);
  assert.equal(source.requests.length, 0);
  await runDueWork(service, 24, clock.now.getTime() + 24 * 3_600_000);
  assert.equal(source.requests.length, CATEGORIES.length);
});

test("settings are read safely", () => {
  assert.deepEqual([undefined, "", "6", "0", "-1", "abc"].map((value) => syncHours(value)), [24, 24, 6, 0, 24, 24]);
  assert.match(databaseUrl("file:./dev.db"), /^file:\/.*\/prisma\/dev\.db$/);
  assert.equal(databaseUrl("file:/data/app.db"), "file:/data/app.db");
  assert.throws(() => databaseUrl("postgresql://user:secret@host/db"), (error: Error) => !error.message.includes("secret"));
});
