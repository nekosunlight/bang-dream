// Stands in for the Haneoka API. Record shapes, the "counted but not listed" behaviour of
// unpublished records and the 403 answer copy the live API (2026-12-31). Names and values are
// made up, because game data must not be stored in this repository.
import { createHash } from "node:crypto";

type Json = Record<string, unknown>;
const text = (value: string) => [`${value} JP`, value, "", "", ""];
const five = <T>(make: (level: number) => T): T[] => [1, 2, 3, 4, 5].map(make);
const keyed = (records: Json[], field: string): Json => Object.fromEntries(records.map((record) => [String(record[field]), record]));
const range = (count: number) => Array.from({ length: count }, (_, i) => i + 1);

export const effect = (level: number, effectType: number, effectValue: number, targetIds: number[] = [], over: Json = {}): Json => ({
  activationTimeSecond: 5, conditionGroup: 0, cumulativeConditionId: 0, effectId: 1, effectLimitCount: 0, effectType, effectValue, executeLimitCount: 0, executeLimitResetConditionGroup: 0,
  level, maxEffectValue: 0, releaseConditionGroup: 0, raw: { _skillTargetIDs: targetIds }, ...(targetIds.length ? { targetIds } : {}), ...over,
});
/** Leader rows lack the duration, cap and release columns. */
export const leaderEffect = (level: number, effectType: number, effectValue: number, targetIds: number[], over: Json = {}): Json => {
  const { activationTimeSecond: _a, effectLimitCount: _b, maxEffectValue: _c, releaseConditionGroup: _d, ...rest } = effect(level, effectType, effectValue, targetIds, over);
  return rest;
};

const BANDS = ["MyGO!!!!!", "Ave Mujica", "Mugendai MewType", "millsage", "Ikka Dumb Rock!"];
const levels = (groups: Record<number, number>) => {
  let levelId = 0;
  return keyed(Object.entries(groups).flatMap(([group, count]) => range(count).map((level) => {
    const rate = Math.min(10_000, 4000 + Math.ceil((6000 * (level - 1)) / (count - 1)));
    return { levelId: ++levelId, group: Number(group), level, exp: 0, performanceRate: rate, technicRate: rate, visualRate: rate };
  })), "levelId");
};

export const member = (cardId: number, over: Json = {}): Json => ({
  cardId, cardName: text(`Test Member ${((cardId - 1) % 25) + 1}`), prefix: text(`Mock Card ${cardId}`), cardType: (cardId % 5) + 1, characterId: ((cardId - 1) % 25) + 1, rarity: 4, memberCardLevelGroup: 3,
  bestMusicTagIds: [((cardId - 1) % 5) + 1], liveSkillId: (cardId % 3) + 1, gekisouSkillId: (cardId % 3) + 1, leaderSkillId: ((cardId - 1) % 5) + 1, releasedAt: [Date.UTC(2026, 0, 1), null, null, null, null],
  stat: { performance: 20_000 + cardId * 100, technique: 21_000 + cardId * 90, visual: 19_000 + cardId * 110 }, ...over,
});
export const snapshot = (supportCardId: number, over: Json = {}): Json => ({
  supportCardId, cardName: text(`Test Member ${supportCardId}`), prefix: text(`Mock Snapshot ${supportCardId}`), cardType: (supportCardId % 5) + 1, characterIds: [((supportCardId - 1) % 25) + 1], rarity: 4, supportCardLevelGroup: 3,
  releasedAt: [Date.UTC(2026, 0, 1)], stat: { performance: 3100, technique: 4000, visual: 3100 },
  resolvedSkills: { support: [{ id: 1, supportSkillId: 1 }], gekisouSupport: [{ id: 1, gekisouSupportSkillId: 1 }] }, ...over,
});
export const chart = (difficulty: number, noteCount: number, ticks: number, traces: number): Json => ({
  difficulty, noteCount, playLevel: 6 * (difficulty + 1), displayLevel: 6 * (difficulty + 1), difficultyEstimate: { quality: { canonicalJudgedCount: noteCount, generatedScoreTicks: ticks, traceCheckCount: traces } },
});
export const song = (musicId: number, over: Json = {}): Json => ({
  musicId, musicTitle: text(`Mock Song ${musicId}`), bandId: (musicId % 5) + 1, bandName: text(BANDS[musicId % 5]!), musicType: (musicId % 5) + 1, musicSound: { durationMs: 112_096 }, publishedAt: [Date.UTC(2026, 0, 1)],
  raw: { _bestMusicTagIDs: [(musicId % 5) + 1] }, gekisou: { missionTypes: [1, 2, 3] }, difficulty: [chart(0, 209, 110, 0), chart(1, 323, 94, 0), chart(2, 532, 84, 1), chart(3, 725, 93, 4)], ...over,
});
export const skill = (field: string, id: number, name: string, effects: Json[], over: Json = {}): Json => ({ id, [field]: id, skillName: text(name), description: text(`About ${name}`), effects, ...over });

export function sampleRecords(sizes = { members: 12, snapshots: 12, songs: 6 }): Record<string, Json> {
  return {
    bands: keyed(BANDS.map((name, i) => ({ bandId: i + 1, bandName: text(name) })), "bandId"),
    characters: keyed(range(25).map((characterId) => ({ characterId, characterName: text(`Test Person ${characterId}`), bandId: ((characterId - 1) % 5) + 1 })), "characterId"),
    skills: keyed([
      skill("liveSkillId", 1, "Score UP", five((l) => effect(l, 2000, 6000 + l * 1000)), { categories: [1] }),
      skill("liveSkillId", 2, "Score UP (LIFE Bonus)", five((l) => effect(l, 2000, 7000, [], { conditionGroup: 22 })), { categories: [2] }),
      skill("liveSkillId", 3, "Score UP (PERFECT)", five((l) => effect(l, 2004, 5000 + l * 1000, [41, 46])), { categories: [3] }),
    ], "liveSkillId"),
    "leader-skills": keyed(BANDS.map((name, i) => skill("leaderSkillId", i + 1, `${name} Technique UP`, five((l) => leaderEffect(l, 1001, l * 3300, [i + 3])))), "leaderSkillId"),
    "gekisou-skills": keyed([1, 2, 3].map((type) => skill("gekisouSkillId", type, `GEKISO ${type}`, five((l) => effect(l, 13_000, l, [], { releaseConditionGroup: 258, triggerConditionGroup: 253, triggerType: 1 })), { gekisouMissionType: type, categories: [3] })), "gekisouSkillId"),
    "support-skills": keyed([skill("supportSkillId", 1, "Support", five((l) => effect(l, 3001, l * 100)))], "supportSkillId"),
    "gekisou-support-skills": keyed([skill("gekisouSupportSkillId", 1, "GEKISO Support", five((l) => effect(l, 4004, 10_000, [46])), { gekisouMissionType: 3 })], "gekisouSupportSkillId"),
    "progression/views/member-card-levels": levels({ 1: 70, 2: 80, 3: 90, 4: 90 }),
    "progression/views/support-card-levels": levels({ 1: 70, 2: 80, 3: 90 }),
    cards: keyed(range(sizes.members).map((id) => member(id)), "cardId"),
    "support-cards": keyed(range(sizes.snapshots).map((id) => snapshot(id)), "supportCardId"),
    songs: keyed(range(sizes.songs).map((id) => song(100_000 + id * 2)), "musicId"), // real ids have gaps
  };
}

export class FakeSource {
  records = sampleRecords();
  /** Exist, are counted, are not listed, and answer 403. */
  unpublished: Record<string, number[]> = {};
  /** Counted, but nothing else is said about them. */
  vanished: Record<string, number> = {};
  /** Answers to give before the normal one, by resource. */
  failures: Record<string, (() => Response | Promise<never>)[]> = {};
  requests: string[] = [];
  delayMs = 0;

  readonly fetch: typeof fetch = async (input, init) => {
    const url = new URL(String(input));
    const resource = decodeURIComponent(url.pathname.replace(/^.*\/api\/v1\//, ""));
    const method = init?.method ?? "GET";
    this.requests.push(`${method} ${resource}${url.searchParams.has("id") ? "?id" : url.searchParams.has("limit") ? "?limit" : ""}`);
    if (this.delayMs) await new Promise((resolve) => setTimeout(resolve, this.delayMs));
    const failure = this.failures[resource]?.shift();
    if (failure) return failure();
    return this.#answer(resource, url.searchParams, method);
  };

  #count(resource: string): number {
    return Object.keys(this.records[resource] ?? {}).length + (this.unpublished[resource]?.length ?? 0) + (this.vanished[resource] ?? 0);
  }

  #answer(resource: string, query: URLSearchParams, method: string): Response {
    if (resource === "catalog") return Response.json({ server: query.get("server"), resources: Object.fromEntries(Object.keys(this.records).filter((name) => !name.includes("/")).map((name) => [name, { kind: "collection", count: this.#count(name) }])) });
    const all = this.records[resource];
    if (all) {
      const etag = `W/"${createHash("sha256").update(JSON.stringify(all)).digest("hex")}"`;
      const ids = query.getAll("id");
      if (ids.length > 100) return Response.json({ error: { code: "too_many" } }, { status: 400 });
      if (ids.length > 0) {
        const hidden = new Set(this.unpublished[resource]?.map(String));
        return Response.json({ items: Object.fromEntries(ids.filter((id) => id in all).map((id) => [id, all[id]])), missing: ids.filter((id) => !(id in all) && !hidden.has(id)) });
      }
      if (query.has("limit")) return Response.json({ items: [], total: this.#count(resource), limit: 1, nextCursor: "next" });
      if (method === "HEAD") return new Response(null, { headers: { etag } });
      // Like the live API, the song list leaves out tags and length.
      const listed = resource === "songs" ? Object.fromEntries(Object.entries(all).map(([id, item]) => { const { raw: _raw, musicSound: _sound, ...rest } = item as Json; return [id, rest]; })) : all;
      // Also like the live API, views are plain lists while collections are keyed by id.
      return Response.json(resource.includes("/") ? Object.values(listed) : listed, { headers: { etag } });
    }
    const [, parent, id] = /^(.*)\/(\d+)$/.exec(resource) ?? [];
    if (parent && this.unpublished[parent]?.includes(Number(id))) return Response.json({ error: { code: "content_unpublished", message: "Content is not public" } }, { status: 403 });
    return Response.json({ error: { code: "not_found" } }, { status: 404 });
  }
}
