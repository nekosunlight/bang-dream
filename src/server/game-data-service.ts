// Fills the game database on first use and keeps it up to date.
//
// Download and validation come first; everything is then saved in one transaction together with
// the new status. If any step fails, the database keeps exactly what it had before.
import { Prisma, type PrismaClient } from "@prisma/client";
import { createHash, randomUUID } from "node:crypto";
import { hostname } from "node:os";
import { linkProblems } from "../services/catalog-view.ts";
import { CATEGORIES, type CategoryName, type GameDataReport } from "../services/game-data.ts";
import { HaneokaClient, SourceError, type ClientOptions } from "../services/haneoka-client.ts";
import { parseCategory } from "../services/haneoka.ts";
import type { Region } from "../services/team-validation.ts";
import { gather, readGameData, saveItems } from "./game-data-store.ts";

const SOURCE_PAGE = "https://docs.haneoka.org/";
const LEASE_MS = 5 * 60_000;
const LOGS_KEPT = 500;
const LOGS_SHOWN = 30;
const PROBLEMS_KEPT = 50;

/**
 * initialize: first import; does nothing once data exists.
 * update:     downloads only categories that changed at the source or are incomplete.
 */
type Mode = "initialize" | "update";

interface Fetched {
  name: CategoryName;
  label: string;
  items: unknown[];
  expected: number;
  retrieved: number;
  withheld: number[];
  problems: string[];
  failed: number;
  etag: string | null;
}

export interface ServiceOptions {
  source?: ClientOptions;
  now?: () => Date;
}


/** Only messages written for the player leave the server; anything else goes to the server log. */
function publicMessage(error: unknown): string {
  if (error instanceof SourceError) return error.message;
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2021") return "The database tables are missing. Stop the app and start it again with npm run dev.";
  console.error("[game data]", error);
  return "Something went wrong while saving. The details are in the server log.";
}

/** True when the process that holds the lock ran on this computer and is gone. */
function holderIsGone(runId: string): boolean {
  const [host, pid] = runId.split("/");
  if (host !== hostname() || Number(pid) === process.pid) return false;
  try {
    process.kill(Number(pid), 0);
    return false;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "ESRCH";
  }
}

export class GameDataService {
  readonly #db: PrismaClient;
  readonly #source: ClientOptions;
  readonly #now: () => Date;
  readonly #running = new Map<Region, Promise<void>>();

  constructor(db: PrismaClient, options: ServiceOptions = {}) {
    this.#db = db;
    this.#source = options.source ?? {};
    this.#now = options.now ?? (() => new Date());
  }

  /** Starts the first import if there is no data. Safe to call any number of times. */
  initialize(region: Region): Promise<void> { return this.#start(region, "initialize"); }

  /** Looks for changes at the source, and finishes an incomplete import. */
  update(region: Region): Promise<void> { return this.#start(region, "update"); }

  /** Requests in this process share one run; #claim keeps other processes out. */
  #start(region: Region, mode: Mode): Promise<void> {
    const current = this.#running.get(region);
    if (current) return current;
    const run = this.#run(region, mode).finally(() => this.#running.delete(region));
    this.#running.set(region, run);
    return run;
  }

  async report(region: Region): Promise<GameDataReport> {
    const state = await this.#db.gameDataState.findUnique({ where: { region }, include: { categories: true, logs: { orderBy: { id: "desc" }, take: LOGS_SHOWN } } });
    const iso = (value: Date | null | undefined) => value?.toISOString() ?? null;
    return {
      region, status: state?.status ?? "NOT_INITIALIZED", currentCategory: state?.currentCategory ?? null, startedAt: iso(state?.startedAt),
      lastCheckedAt: iso(state?.lastCheckedAt), lastSuccessAt: iso(state?.lastSuccessAt), dataUpdatedAt: iso(state?.dataUpdatedAt), sourceVersion: state?.sourceVersion ?? null, error: state?.error ?? null,
      categories: CATEGORIES.map(({ name, label }) => {
        const row = state?.categories.find((category) => category.name === name);
        return {
          name, label, expected: row?.expected ?? null, retrieved: row?.retrieved ?? null, imported: row?.imported ?? null, failed: row?.failed ?? null,
          withheld: (row?.withheld as number[] | null | undefined) ?? [], problems: (row?.problems as string[] | null | undefined) ?? [],
        };
      }),
      logs: (state?.logs ?? []).map(({ at, level, category, message }) => ({ at: at.toISOString(), level, category, message })),
    };
  }

  /** Takes the lock in a single statement, so only one caller can win. */
  async #claim(region: Region, mode: Mode, runId: string): Promise<boolean> {
    await this.#db.gameDataState.upsert({ where: { region }, create: { region }, update: {} }).catch((error: unknown) => {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002")) throw error; // another process created it first
    });
    const state = await this.#db.gameDataState.findUniqueOrThrow({ where: { region } });
    const now = this.#now();
    const free: Prisma.GameDataStateWhereInput[] = [{ runId: null }, { lockedUntil: { lt: now } }];
    if (state.runId && holderIsGone(state.runId)) free.push({ runId: state.runId });
    const { count } = await this.#db.gameDataState.updateMany({
      where: { region, OR: free, ...(mode === "initialize" ? { dataUpdatedAt: null } : {}) },
      data: { runId, lockedUntil: new Date(now.getTime() + LEASE_MS), startedAt: now, finishedAt: null, error: null, ...(state.dataUpdatedAt ? {} : { status: "INITIALIZING" }) },
    });
    return count === 1;
  }

  async #run(region: Region, mode: Mode): Promise<void> {
    const runId = `${hostname()}/${process.pid}/${randomUUID()}`;
    if (!(await this.#claim(region, mode, runId))) return;
    const log = async (level: "info" | "warning" | "error", message: string, category: string | null = null) => {
      await this.#db.importLog.create({ data: { region, runId, at: this.#now(), level, category, message } });
    };
    try {
      await log("info", mode === "initialize" ? "First import started" : "Checking for changes");
      const fetched = await this.#download(region, runId, log);
      if (fetched.length === 0) {
        await log("info", "Nothing has changed at the source");
        await this.#finish(region, runId, { lastCheckedAt: this.#now() });
      } else {
        await this.#save(region, runId, fetched, log);
      }
    } catch (error) {
      const message = publicMessage(error);
      await log("error", message).catch(() => {});
      const state = await this.#db.gameDataState.findUnique({ where: { region } });
      // Data from an earlier import is still complete and usable, so its status stays.
      await this.#finish(region, runId, { error: message, ...(state?.dataUpdatedAt ? {} : { status: "FAILED" }) });
    } finally {
      const last = await this.#db.importLog.findFirst({ where: { region }, orderBy: { id: "desc" }, skip: LOGS_KEPT }).catch(() => null);
      if (last) await this.#db.importLog.deleteMany({ where: { region, id: { lte: last.id } } });
    }
  }

  async #finish(region: Region, runId: string, data: Prisma.GameDataStateUpdateManyMutationInput): Promise<void> {
    await this.#db.gameDataState.updateMany({ where: { region, runId }, data: { ...data, runId: null, lockedUntil: null, currentCategory: null, finishedAt: this.#now() } });
  }

  async #download(region: Region, runId: string, log: (level: "info" | "warning" | "error", message: string, category?: string | null) => Promise<void>): Promise<Fetched[]> {
    const known = new Map((await this.#db.importCategory.findMany({ where: { region } })).map((row) => [row.name, row]));
    const first = (await this.#db.gameDataState.findUniqueOrThrow({ where: { region } })).dataUpdatedAt === null;
    if (first) await this.#db.importCategory.deleteMany({ where: { region } }); // counts of an earlier failed attempt
    const retries: Promise<void>[] = [];
    let category: string | null = null;
    const client = new HaneokaClient(region, { ...this.#source, onRetry: (message) => { retries.push(log("warning", message, category).catch(() => {})); } });
    let counts: Record<string, number> | undefined;

    const fetched: Fetched[] = [];
    for (const { name, label, resource } of CATEGORIES) {
      category = name;
      const { count } = await this.#db.gameDataState.updateMany({ where: { region, runId }, data: { currentCategory: label, lockedUntil: new Date(this.#now().getTime() + LEASE_MS) } });
      if (count === 0) throw new Error("Another process took over this import");
      const before = first ? undefined : known.get(name);
      const complete = before?.failed === 0 && before.etag !== null;
      if (complete && (await client.version(resource)) === before.etag) continue;

      counts ??= await client.counts();
      const isView = resource.includes("/");
      const result = await this.#category(client, name, label, resource, isView ? await client.viewCount(resource) : counts[resource]);
      fetched.push(result);
      const row = { expected: result.expected, retrieved: result.retrieved, withheld: result.withheld, problems: result.problems.slice(0, PROBLEMS_KEPT), failed: result.failed };
      // While data exists, the old numbers stay until the new data is saved with them.
      if (first) await this.#db.importCategory.upsert({ where: { region_name: { region, name } }, create: { region, name, ...row }, update: row });
      await log(result.failed > 0 ? "warning" : "info", `${label}: received ${result.retrieved} of ${result.expected}`, name);
      if (result.withheld.length > 0) await log("info", `${label}: the source has not published ${result.withheld.join(", ")} yet`, name);
      for (const problem of result.problems.slice(0, PROBLEMS_KEPT)) await log("warning", problem, name);
    }
    await Promise.all(retries);
    return fetched;
  }

  async #category(client: HaneokaClient, name: CategoryName, label: string, resource: string, count: number | undefined): Promise<Fetched> {
    if (count === undefined) throw new SourceError(`Haneoka did not give a count for ${resource}`);
    const { records: listed, etag } = await client.collection(resource);
    let records = listed;
    const ids = Object.keys(listed).map(Number);
    if (name === "songs") records = (await client.byId(resource, ids)).records; // the list leaves out tags and length
    const retrieved = Object.keys(records).length;
    const withheld = resource.includes("/") ? [] : await client.withheld(resource, ids, count - ids.length);
    const { items, problems } = parseCategory(name, records);
    const missing = Math.max(0, count - withheld.length - retrieved);
    if (missing > 0) problems.unshift(`${missing} of ${count} records did not arrive, and the source did not say why`);
    if (items.length === 0) throw new SourceError(`${label}: no usable records arrived${problems[0] ? ` (${problems[0]})` : ""}`);
    return { name, label, items, expected: Math.max(count, retrieved), retrieved, withheld, problems, failed: problems.length - (missing > 0 ? 1 : 0) + missing, etag };
  }

  async #save(region: Region, runId: string, fetched: Fetched[], log: (level: "info" | "warning" | "error", message: string, category?: string | null) => Promise<void>): Promise<void> {
    const byName = Object.fromEntries(fetched.map((category) => [category.name, category.items]));
    const data = gather(await readGameData(this.#db, region), byName);
    const bad = linkProblems(data);
    for (const category of fetched) {
      const refused = category.name in bad ? bad[category.name as keyof typeof bad] : new Map<number, string>();
      if (refused.size === 0) continue;
      category.items = (category.items as { gameId: number }[]).filter((item) => !refused.has(item.gameId));
      category.failed += refused.size;
      const problems = [...refused].map(([id, reason]) => `Record ${id}: ${reason}`);
      category.problems.push(...problems);
      for (const problem of problems.slice(0, PROBLEMS_KEPT)) await log("warning", problem, category.name);
      if (category.items.length === 0) throw new SourceError(`${category.label}: no usable records arrived (${problems[0]})`);
    }

    const now = this.#now();
    const result = await this.#db.$transaction(async (tx) => {
      // Fails if another process took over, so two runs can never both save.
      const { count } = await tx.gameDataState.updateMany({ where: { region, runId }, data: { currentCategory: "Saving", lockedUntil: new Date(now.getTime() + LEASE_MS) } });
      if (count === 0) throw new Error("Another process took over this import");
      const before = new Map((await tx.importCategory.findMany({ where: { region } })).map((row) => [row.name, row]));
      const etags = CATEGORIES.map(({ name }) => fetched.find((category) => category.name === name)?.etag ?? before.get(name)?.etag ?? "");
      const version = createHash("sha256").update(etags.join("\n")).digest("hex").slice(0, 12);
      const saved = await saveItems(tx, region, fetched.map(({ name, items }) => [name, items]), { version, at: now, url: SOURCE_PAGE });
      for (const { name, expected, retrieved, withheld, problems, failed, items, etag } of fetched) {
        const row = { expected, retrieved, withheld, problems: problems.slice(0, PROBLEMS_KEPT), failed, imported: items.length, etag };
        await tx.importCategory.upsert({ where: { region_name: { region, name } }, create: { region, name, ...row }, update: row });
      }
      const rows = await tx.importCategory.findMany({ where: { region } });
      // READY needs every category present, with nothing refused and nothing unexplained.
      const complete = CATEGORIES.every(({ name }) => { const row = rows.find((one) => one.name === name); return row?.failed === 0 && (row.imported ?? 0) > 0; });
      await tx.gameDataState.update({
        where: { region },
        data: { status: complete ? "READY" : "PARTIAL", lastCheckedAt: now, sourceVersion: version, ...(complete ? { lastSuccessAt: now } : {}), ...(saved.total > 0 ? { dataUpdatedAt: now } : {}) },
      });
      return { ...saved, complete };
    }, { maxWait: 20_000, timeout: 120_000 });

    await log(result.complete ? "info" : "warning", `${result.complete ? "Complete" : "Incomplete"}: ${result.total} new or changed records saved`);
    await this.#finish(region, runId, {});
  }
}

