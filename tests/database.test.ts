// Runs the real migrations on an in-memory SQLite database and tries to break the rules.
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

const dir = new URL("../prisma/migrations/", import.meta.url);

type Row = Record<string, string | number | null>;

function insert(db: DatabaseSync, table: string, row: Row): void {
  const keys = Object.keys(row);
  db.prepare(`INSERT INTO "${table}" (${keys.map((k) => `"${k}"`).join()}) VALUES (${keys.map(() => "?").join()})`).run(...Object.values(row));
}

/** Two regions that share every game id, one collection each, plus a second Global collection. */
function setup(): DatabaseSync {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  for (const entry of readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort()) {
    db.exec(readFileSync(new URL(`${entry}/migration.sql`, dir), "utf8"));
  }
  insert(db, "DataSource", { id: "src", name: "test", fetchedAt: "2026-12-30" });
  for (const region of ["GLOBAL", "JP"]) {
    insert(db, "Band", { region, gameId: 1, name: `Band ${region}`, sourceId: "src" });
    insert(db, "Character", { region, gameId: 1, name: `Character ${region}`, bandId: 1, sourceId: "src" });
    insert(db, "Skill", { id: `skill-${region}`, region, kind: "LIVE", gameId: 1, name: "s", sourceId: "src" });
    for (let n = 1; n <= 6; n++) {
      insert(db, "MemberCard", { id: `card${n}-${region}`, region, gameId: n, characterId: 1, name: "m", rarity: 3, sourceId: "src", updatedAt: "2026-12-30" });
      insert(db, "SnapshotCard", { id: `snap${n}-${region}`, region, gameId: n, name: "s", rarity: 3, sourceId: "src", updatedAt: "2026-12-30" });
    }
  }
  for (const [id, region] of [["g1", "GLOBAL"], ["g2", "GLOBAL"], ["jp", "JP"]] as const) {
    insert(db, "UserCollection", { id, name: id, region, updatedAt: "2026-12-30" });
    for (let n = 1; n <= 6; n++) {
      insert(db, "UserMemberCard", { id: `${id}-m${n}`, region, collectionId: id, cardId: `card${n}-${region}` });
      insert(db, "UserSnapshotCard", { id: `${id}-s${n}`, region, collectionId: id, cardId: `snap${n}-${region}` });
    }
  }
  insert(db, "SavedTeam", { id: "team", collectionId: "g1", name: "t" });
  return db;
}

const slot = (n: number, over: Row = {}): Row => ({ teamId: "team", collectionId: "g1", position: n, memberId: `g1-m${n}`, snapshotId: `g1-s${n}`, ...over });
const FK = /FOREIGN KEY constraint failed/;
const UNIQUE = /UNIQUE constraint failed/;
const CHECK = /CHECK constraint failed/;

test("Global and JP can share game ids", () => {
  const db = setup();
  assert.deepEqual(db.prepare(`SELECT name FROM "Band" WHERE gameId = 1 ORDER BY region`).all().map((r) => r.name), ["Band GLOBAL", "Band JP"]);
  assert.throws(() => insert(db, "Band", { region: "JP", gameId: 1, name: "x", sourceId: "src" }), UNIQUE);
});

test("game data cannot point at the other region", () => {
  const db = setup();
  insert(db, "Band", { region: "JP", gameId: 77, name: "JP only", sourceId: "src" });
  insert(db, "Character", { region: "JP", gameId: 77, name: "JP only", bandId: 77, sourceId: "src" });
  const card = { id: "x", region: "GLOBAL", gameId: 99, characterId: 1, name: "x", rarity: 3, sourceId: "src", updatedAt: "2026-12-30" };
  assert.throws(() => insert(db, "Character", { region: "GLOBAL", gameId: 78, name: "x", bandId: 77, sourceId: "src" }), FK);
  assert.throws(() => insert(db, "MemberCard", { ...card, characterId: 77 }), FK);
  assert.throws(() => insert(db, "MemberCard", { ...card, liveSkillId: "skill-JP" }), FK);
  assert.throws(() => insert(db, "SnapshotSkill", { region: "GLOBAL", snapshotId: "snap1-GLOBAL", skillId: "skill-JP" }), FK);
  assert.throws(() => insert(db, "SnapshotCharacter", { region: "GLOBAL", snapshotId: "snap1-GLOBAL", characterId: 77 }), FK);
  insert(db, "MemberCard", { ...card, liveSkillId: "skill-GLOBAL" });
});

test("a collection cannot own cards from the other region", () => {
  const db = setup();
  db.exec(`DELETE FROM "UserMemberCard" WHERE id = 'g1-m6'; DELETE FROM "UserSnapshotCard" WHERE id = 'g1-s6'`);
  for (const region of ["GLOBAL", "JP"]) {
    assert.throws(() => insert(db, "UserMemberCard", { id: "x", region, collectionId: "g1", cardId: "card6-JP" }), FK);
    assert.throws(() => insert(db, "UserSnapshotCard", { id: "x", region, collectionId: "g1", cardId: "snap6-JP" }), FK);
  }
});

test("team slots: positions, duplicates and size", () => {
  const db = setup();
  for (let n = 1; n <= 5; n++) insert(db, "TeamSlot", slot(n));
  for (const position of [0, 6, -1]) assert.throws(() => insert(db, "TeamSlot", slot(6, { position })), CHECK);
  assert.throws(() => insert(db, "TeamSlot", slot(6, { position: 1 })), UNIQUE);
  db.exec(`DELETE FROM "TeamSlot" WHERE position = 5`);
  assert.throws(() => insert(db, "TeamSlot", slot(5, { memberId: "g1-m1" })), UNIQUE);
  assert.throws(() => insert(db, "TeamSlot", slot(5, { snapshotId: "g1-s1" })), UNIQUE);
});

test("team slots: several empty Snapshots are allowed", () => {
  const db = setup();
  for (let n = 1; n <= 5; n++) insert(db, "TeamSlot", slot(n, { snapshotId: null }));
});

test("team slots cannot use another collection's cards", () => {
  const db = setup();
  for (const other of ["g2", "jp"]) {
    assert.throws(() => insert(db, "TeamSlot", slot(1, { memberId: `${other}-m1` })), FK);
    assert.throws(() => insert(db, "TeamSlot", slot(1, { snapshotId: `${other}-s1` })), FK);
    assert.throws(() => insert(db, "TeamSlot", slot(1, { collectionId: other, memberId: `${other}-m1`, snapshotId: null })), FK);
  }
});

test("a card in a team cannot be deleted, but its whole collection can", () => {
  const db = setup();
  insert(db, "TeamSlot", slot(1));
  assert.throws(() => db.exec(`DELETE FROM "UserMemberCard" WHERE id = 'g1-m1'`), FK);
  db.exec(`DELETE FROM "UserCollection" WHERE id = 'g1'`);
  assert.equal(db.prepare(`SELECT count(*) AS n FROM "TeamSlot"`).get()?.n, 0);
});

test("provenOptimal needs a complete search with zero unresolved branches", () => {
  const db = setup();
  const result = (id: string, over: Row): Row => ({ id, region: "GLOBAL", collectionId: "g1", objective: "TOTAL_POWER", engineVersion: "0.2.0", settings: "{}", inputs: "{}", teams: "[]", searchStatus: "COMPLETE", unresolvedBranches: 0, provenOptimal: 1, ...over });
  insert(db, "OptimizationResult", result("ok", {}));
  insert(db, "OptimizationResult", result("open", { searchStatus: "STOPPED", unresolvedBranches: null, provenOptimal: 0 }));
  assert.throws(() => insert(db, "OptimizationResult", result("a", { searchStatus: "STOPPED" })), CHECK);
  assert.throws(() => insert(db, "OptimizationResult", result("b", { unresolvedBranches: 3 })), CHECK);
  assert.throws(() => insert(db, "OptimizationResult", result("c", { unresolvedBranches: null })), CHECK);
  insert(db, "OptimizationResultSource", { resultId: "ok", sourceId: "src" });
});

test("sections, results and provenance", () => {
  const db = setup();
  insert(db, "Song", { id: "song-JP", region: "JP", gameId: 1, title: "s", bandId: 1, sourceId: "src", updatedAt: "2026-12-30" });
  insert(db, "SongChart", { id: "chart-JP", region: "JP", songId: "song-JP", difficulty: "EXPERT", level: 25, noteCount: 1, sourceId: "src" });
  assert.throws(() => insert(db, "SongChart", { id: "x", region: "GLOBAL", songId: "song-JP", difficulty: "HARD", level: 1, noteCount: 1, sourceId: "src" }), FK);
  assert.throws(() => insert(db, "SongSection", { songId: "song-JP", index: 4, type: "JUST", sourceId: "src" }), CHECK);
  assert.throws(() => insert(db, "OptimizationResult", { id: "x", region: "GLOBAL", collectionId: "g1", chartId: "chart-JP", objective: "SONG_SCORE", engineVersion: "0", settings: "{}", inputs: "{}", teams: "[]", searchStatus: "STOPPED" }), FK);
  assert.throws(() => insert(db, "Band", { region: "JP", gameId: 5, name: "x", sourceId: "missing" }), FK);
  assert.throws(() => db.exec(`DELETE FROM "DataSource" WHERE id = 'src'`), FK);
});

test("null and zero stay different", () => {
  const db = setup();
  const effect = { skillId: "skill-JP", level: 1, effectType: 2000, effectValue: 0, targetIds: "[]" };
  insert(db, "SkillEffect", { id: "zero", ...effect, position: 0, conditionGroup: 0 });
  insert(db, "SkillEffect", { id: "unknown", ...effect, position: 1, conditionGroup: null });
  assert.deepEqual(db.prepare(`SELECT conditionGroup FROM "SkillEffect" ORDER BY position`).all().map((r) => r.conditionGroup), [0, null]);
});
