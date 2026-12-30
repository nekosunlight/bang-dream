// The one GameDataService of this server process, and its background schedule.
import type { Region } from "../services/team-validation.ts";
import { databaseUrl, openDatabase } from "./database.ts";
import { GameDataService } from "./game-data-service.ts";
import type { PrismaClient } from "@prisma/client";

const DEFAULT_SYNC_HOURS = 24;
const TICK_MS = 30 * 60_000;

interface Shared { db: PrismaClient; service: GameDataService }
// Next.js can load this module more than once in one process, so the instance lives on globalThis.
const shared = globalThis as { gameData?: Promise<Shared> | undefined; gameDataTimer?: ReturnType<typeof setInterval> };

export function gameData(): Promise<Shared> {
  shared.gameData ??= openDatabase(databaseUrl()).then((db) => ({ db, service: new GameDataService(db, { source: { baseUrl: process.env.HANEOKA_API_URL } }) }));
  shared.gameData.catch(() => { shared.gameData = undefined; }); // try again on the next request
  return shared.gameData;
}

/** Hours between checks. 0 turns background checks off; anything unreadable means the default. */
export function syncHours(value = process.env.GAME_DATA_SYNC_HOURS): number {
  const hours = value === undefined || value.trim() === "" ? NaN : Number(value);
  return Number.isFinite(hours) && hours >= 0 ? hours : DEFAULT_SYNC_HOURS;
}

/** First import for Global; update for any region that already has data and is due. */
export async function runDueWork(service: GameDataService, hours: number, now = Date.now()): Promise<void> {
  for (const region of ["GLOBAL", "JP"] satisfies Region[]) {
    const report = await service.report(region);
    // JP is large and not everyone plays it, so its first import waits until someone opens it.
    if (report.dataUpdatedAt === null) { if (region === "GLOBAL") await service.initialize(region); continue; }
    const age = report.lastCheckedAt ? now - Date.parse(report.lastCheckedAt) : Infinity;
    if (hours > 0 && age >= hours * 3_600_000) await service.update(region);
  }
}

export function startBackgroundWork(): void {
  clearInterval(shared.gameDataTimer);
  const work = () => gameData().then(({ service }) => runDueWork(service, syncHours())).catch((error: unknown) => console.error("[game data]", error));
  shared.gameDataTimer = setInterval(work, TICK_MS);
  shared.gameDataTimer.unref();
  void work();
}
