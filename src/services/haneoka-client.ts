// Downloads from the documented Haneoka API (https://docs.haneoka.org/).
// Its terms allow personal, non-commercial use at a reasonable rate, so requests go one at a
// time with a pause between them.

const DEFAULT_URL = "https://haneoka.org/api/v1";
const ATTEMPTS = 4;
const BATCH = 100;
/** Most ids to test when working out which records the source holds back. */
const MAX_PROBES = 300;

export interface ClientOptions {
  baseUrl?: string | undefined;
  fetch?: typeof globalThis.fetch;
  /** Between requests. Retries wait longer. */
  pauseMs?: number;
  timeoutMs?: number;
  onRetry?: (message: string) => void;
}

/** A failure talking to the source. The message is safe to show. */
export class SourceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SourceError";
  }
}

type Json = Record<string, unknown>;
/** Collections are keyed by id; views are plain lists. */
export interface Collection { records: Json | unknown[]; etag: string | null }

const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);
const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
/** Compression can change how a tag is written without changing the content. */
const cleanTag = (tag: string | null) => tag?.replace(/^W\//, "").replaceAll('"', "").replace(/-(gzip|br|zstd)$/, "") || null;

export class HaneokaClient {
  readonly #server: string;
  readonly #baseUrl: string;
  readonly #fetch: typeof globalThis.fetch;
  readonly #pauseMs: number;
  readonly #timeoutMs: number;
  readonly #onRetry: (message: string) => void;
  #last: Promise<unknown> = Promise.resolve();

  constructor(region: "GLOBAL" | "JP", options: ClientOptions = {}) {
    this.#server = region === "JP" ? "jp" : "intl";
    this.#baseUrl = options.baseUrl ?? DEFAULT_URL;
    this.#fetch = options.fetch ?? globalThis.fetch;
    this.#pauseMs = options.pauseMs ?? 400;
    this.#timeoutMs = options.timeoutMs ?? 30_000;
    this.#onRetry = options.onRetry ?? (() => {});
  }

  /** One request at a time, with the pause after each. */
  #request(resource: string, query: [string, string][] = [], method = "GET"): Promise<Response> {
    const next = this.#last.then(() => this.#attempt(resource, query, method));
    this.#last = next.catch(() => {}).then(() => wait(this.#pauseMs));
    return next;
  }

  async #attempt(resource: string, query: [string, string][], method: string): Promise<Response> {
    const url = `${this.#baseUrl}/${resource}?${new URLSearchParams([["server", this.#server], ...query])}`;
    for (let attempt = 1; ; attempt++) {
      let problem: string;
      let delay = this.#pauseMs * 2 ** attempt * (1 + Math.random() / 2);
      try {
        const response = await this.#fetch(url, { method, headers: { accept: "application/json", "user-agent": "our-notes-team-builder (personal use)" }, signal: AbortSignal.timeout(this.#timeoutMs) });
        if (response.status !== 408 && response.status !== 429 && response.status < 500) return response;
        problem = `answered ${response.status}`;
        const seconds = Number(response.headers.get("retry-after"));
        if (seconds > 0) delay = Math.min(seconds * 1000, 60_000);
      } catch (error) {
        problem = error instanceof DOMException && error.name === "TimeoutError" ? `did not answer within ${this.#timeoutMs / 1000} seconds` : "could not be reached";
      }
      if (attempt === ATTEMPTS) throw new SourceError(`Haneoka ${problem} for ${resource}, after ${ATTEMPTS} tries`);
      this.#onRetry(`${resource}: Haneoka ${problem}, trying again (${attempt + 1} of ${ATTEMPTS})`);
      await wait(delay);
    }
  }

  async #json(resource: string, query: [string, string][] = []): Promise<{ body: Json; etag: string | null }> {
    const { body, etag } = await this.#read(resource, query);
    if (!isObject(body)) throw new SourceError(`Haneoka sent an unreadable answer for ${resource}`);
    return { body, etag };
  }

  async #read(resource: string, query: [string, string][]): Promise<{ body: unknown; etag: string | null }> {
    const response = await this.#request(resource, query);
    if (!response.ok) throw new SourceError(`Haneoka answered ${response.status} for ${resource}`);
    return { body: (await response.json().catch(() => null)) as unknown, etag: cleanTag(response.headers.get("etag")) };
  }

  /** How many records the source says each collection has, including ones it holds back. */
  async counts(): Promise<Record<string, number>> {
    const { body } = await this.#json("catalog");
    if (!isObject(body.resources)) throw new SourceError("Haneoka sent an unreadable answer for catalog");
    return Object.fromEntries(Object.entries(body.resources).flatMap(([name, entry]) => (isObject(entry) && typeof entry.count === "number" ? [[name, entry.count]] : [])));
  }

  /** Views are not in the catalog counts, but a paged request states the total. */
  async viewCount(resource: string): Promise<number> {
    const { body } = await this.#json(resource, [["limit", "1"]]);
    if (typeof body.total !== "number") throw new SourceError(`Haneoka did not give a total for ${resource}`);
    return body.total;
  }

  /** The whole collection in one answer. */
  async collection(resource: string): Promise<Collection> {
    const { body, etag } = await this.#read(resource, []);
    if (!isObject(body) && !Array.isArray(body)) throw new SourceError(`Haneoka sent an unreadable answer for ${resource}`);
    return { records: body, etag };
  }

  /** Version tag only, without downloading the collection. null = the source gave none. */
  async version(resource: string): Promise<string | null> {
    const response = await this.#request(resource, [], "HEAD");
    return response.ok ? cleanTag(response.headers.get("etag")) : null;
  }

  /** Full records by id. `missing` = ids the source says do not exist. Ids in neither are held back. */
  async byId(resource: string, ids: readonly number[]): Promise<{ records: Json; missing: Set<number> }> {
    const records: Json = {};
    const missing = new Set<number>();
    for (let start = 0; start < ids.length; start += BATCH) {
      const { body } = await this.#json(resource, ids.slice(start, start + BATCH).map((id) => ["id", String(id)]));
      if (!isObject(body.items) || !Array.isArray(body.missing)) throw new SourceError(`Haneoka sent an unreadable answer for ${resource}`);
      Object.assign(records, body.items);
      for (const id of body.missing) missing.add(Number(id));
    }
    return { records, missing };
  }

  /**
   * Finds records that exist but are not public. The source counts them in its total, leaves them
   * out of the list, and answers 403 "content_unpublished" when asked for one. Their content is
   * never requested in any other way; only the id is recorded.
   */
  async withheld(resource: string, have: readonly number[], shortfall: number): Promise<number[]> {
    if (have.length === 0 || shortfall <= 0) return [];
    const known = new Set(have);
    const highest = Math.max(...have);
    const candidates: number[] = [];
    for (let id = Math.min(...have); id <= highest + BATCH && candidates.length < MAX_PROBES; id++) if (!known.has(id)) candidates.push(id);
    const { records, missing } = await this.byId(resource, candidates);
    const confirmed: number[] = [];
    for (const id of candidates) {
      if (missing.has(id) || String(id) in records || confirmed.length === shortfall) continue;
      const response = await this.#request(`${resource}/${id}`);
      const body: unknown = await response.json().catch(() => null);
      if (response.status === 403 && isObject(body) && isObject(body.error) && body.error.code === "content_unpublished") confirmed.push(id);
    }
    return confirmed;
  }
}
