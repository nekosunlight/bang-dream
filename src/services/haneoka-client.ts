// Downloads catalog data from the documented Haneoka API (https://docs.haneoka.org/).
// Its terms allow personal, non-commercial use at a reasonable rate, so requests go one at a
// time with a pause, and a finished download is reused for a while.
import type { HaneokaData } from "./haneoka.ts";
import type { Region } from "./team-validation.ts";

const DEFAULT_URL = "https://haneoka.org/api/v1";
const PAUSE_MS = 400;
const MAX_PAGES = 50;
const REUSE_MS = 15 * 60_000;

export interface ClientOptions {
  baseUrl?: string;
  fetch?: typeof globalThis.fetch;
  pauseMs?: number;
}

const RESOURCES: Record<keyof HaneokaData, string> = {
  characters: "characters",
  bands: "bands",
  cards: "cards",
  supportCards: "support-cards",
  songs: "songs",
  memberLevels: "progression/views/member-card-levels",
  supportLevels: "progression/views/support-card-levels",
};

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function getPage(url: URL, options: Required<ClientOptions>): Promise<{ items: { value: unknown }[]; total: number; nextCursor: string | null }> {
  for (let attempt = 1; ; attempt++) {
    const response = await options.fetch(url, { headers: { accept: "application/json", "user-agent": "our-notes-team-builder (personal use)" }, signal: AbortSignal.timeout(30_000) });
    if (response.ok) {
      const page = (await response.json()) as { items?: unknown; total?: unknown; nextCursor?: unknown };
      if (!Array.isArray(page.items) || typeof page.total !== "number" || (page.nextCursor !== null && typeof page.nextCursor !== "string")) throw new Error(`Unexpected answer from ${url.pathname}`);
      return page as { items: { value: unknown }[]; total: number; nextCursor: string | null };
    }
    const retry = response.status === 429 || response.status >= 500;
    if (!retry || attempt === 3) throw new Error(`Haneoka answered ${response.status} for ${url.pathname}`);
    const seconds = Number(response.headers.get("retry-after"));
    await wait(Math.min(seconds > 0 ? seconds * 1000 : options.pauseMs * 5 * attempt, 30_000));
  }
}

async function getAll(resource: string, server: string, options: Required<ClientOptions>): Promise<unknown[]> {
  const values: unknown[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < MAX_PAGES; page++) {
    const url = new URL(`${options.baseUrl}/${resource}`);
    url.searchParams.set("server", server);
    url.searchParams.set("limit", "100");
    if (cursor) url.searchParams.set("cursor", cursor);
    const result = await getPage(url, options);
    values.push(...result.items.map((item) => item.value));
    await wait(options.pauseMs);
    if (result.nextCursor === null) {
      if (values.length !== result.total) throw new Error(`${resource}: got ${values.length} of ${result.total} records`);
      return values;
    }
    cursor = result.nextCursor;
  }
  throw new Error(`${resource}: too many pages`);
}

export async function downloadHaneoka(region: Region, options: ClientOptions = {}): Promise<HaneokaData> {
  const settings: Required<ClientOptions> = { baseUrl: options.baseUrl ?? DEFAULT_URL, fetch: options.fetch ?? globalThis.fetch, pauseMs: options.pauseMs ?? PAUSE_MS };
  const server = region === "JP" ? "jp" : "intl";
  const data: Partial<HaneokaData> = {};
  for (const [key, resource] of Object.entries(RESOURCES) as [keyof HaneokaData, string][]) data[key] = await getAll(resource, server, settings);
  return data as HaneokaData;
}

const recent = new Map<Region, { at: number; data: Promise<HaneokaData> }>();

/** Shares one download between repeated or simultaneous requests. A failed one is not kept. */
export function reuseHaneoka(region: Region, options?: ClientOptions): Promise<HaneokaData> {
  const last = recent.get(region);
  if (last && Date.now() - last.at < REUSE_MS) return last.data;
  const data = downloadHaneoka(region, options);
  recent.set(region, { at: Date.now(), data });
  data.catch(() => recent.delete(region));
  return data;
}
