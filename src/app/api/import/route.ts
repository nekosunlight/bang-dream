import { convertHaneoka } from "../../../services/haneoka.ts";
import { reuseHaneoka } from "../../../services/haneoka-client.ts";

const LOCAL = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * Downloads card data for the person running the app. Haneoka's terms rule out republishing its
 * data, so this answers only on the computer the app runs on, and only to the app's own pages.
 */
export async function POST(request: Request): Promise<Response> {
  const host = new URL(`http://${request.headers.get("host") ?? ""}`).hostname;
  if (!LOCAL.has(host) || request.headers.get("sec-fetch-site") !== "same-origin") {
    return Response.json({ error: "Import works only when the app runs on your own computer." }, { status: 403 });
  }
  const { region } = (await request.json().catch(() => ({}))) as { region?: unknown };
  if (region !== "GLOBAL" && region !== "JP") return Response.json({ error: "Unknown region" }, { status: 400 });
  try {
    const baseUrl = process.env.HANEOKA_API_URL; // for tests against a stand-in server
    const data = await reuseHaneoka(region, baseUrl ? { baseUrl } : {});
    return Response.json(convertHaneoka(region, data, Date.now()));
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Download failed" }, { status: 502 });
  }
}
