import { gameData } from "../../../server/game-data.ts";
import { badRegion, readRegion, refuseRemote, serverError } from "../../../server/local-only.ts";

/** Import status. Asking for a region that has no data yet also starts its first import. */
export async function GET(request: Request): Promise<Response> {
  const refused = refuseRemote(request);
  if (refused) return refused;
  const region = readRegion(new URL(request.url).searchParams.get("region"));
  if (!region) return badRegion();
  try {
    const { service } = await gameData();
    const report = await service.report(region);
    // A failed import waits for the player to retry. INITIALIZING is included so that an import
    // left behind by a stopped server is picked up; a live one is left alone.
    if (report.status === "NOT_INITIALIZED" || report.status === "INITIALIZING") void service.initialize(region).catch((error: unknown) => console.error("[game data]", error));
    return Response.json(report);
  } catch (error) {
    return serverError(error);
  }
}

/** Retry after a failure, or check for changes now. Returns at once; progress is in GET. */
export async function POST(request: Request): Promise<Response> {
  const refused = refuseRemote(request);
  if (refused) return refused;
  const body = (await request.json().catch(() => null)) as { region?: unknown } | null;
  const region = readRegion(body?.region);
  if (!region) return badRegion();
  try {
    const { service } = await gameData();
    void service.update(region).catch((error: unknown) => console.error("[game data]", error));
    return Response.json({ started: true }, { status: 202 });
  } catch (error) {
    return serverError(error);
  }
}
