import { gameData } from "../../../../server/game-data.ts";
import { readGameData } from "../../../../server/game-data-store.ts";
import { badRegion, readRegion, refuseRemote, serverError } from "../../../../server/local-only.ts";
import { toCatalog } from "../../../../services/catalog-view.ts";

/** Cards, Snapshots, songs and level curves for the pages, with the version they belong to. */
export async function GET(request: Request): Promise<Response> {
  const refused = refuseRemote(request);
  if (refused) return refused;
  const region = readRegion(new URL(request.url).searchParams.get("region"));
  if (!region) return badRegion();
  try {
    const { db, service } = await gameData();
    const { dataUpdatedAt } = await service.report(region);
    if (!dataUpdatedAt) return Response.json({ error: "Game data has not been imported yet." }, { status: 409 });
    return Response.json({ dataUpdatedAt, catalog: toCatalog(region, await readGameData(db, region), Date.now()) });
  } catch (error) {
    return serverError(error);
  }
}
