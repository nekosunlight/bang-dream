const LOCAL = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * Haneoka's terms rule out republishing its data, so the game data routes answer only on the
 * computer the app runs on, and only to the app's own pages.
 */
export function refuseRemote(request: Request): Response | null {
  const host = new URL(`http://${request.headers.get("host") || "unknown"}`).hostname;
  if (LOCAL.has(host) && request.headers.get("sec-fetch-site") === "same-origin") return null;
  return Response.json({ error: "Game data is available only when the app runs on your own computer." }, { status: 403 });
}

export const readRegion = (value: unknown): "GLOBAL" | "JP" | null => (value === "GLOBAL" || value === "JP" ? value : null);

export const badRegion = () => Response.json({ error: "Unknown region" }, { status: 400 });

export function serverError(error: unknown): Response {
  console.error("[game data]", error);
  const missing = (error as { code?: unknown } | null)?.code === "P2021";
  return Response.json({ error: missing ? "The database tables are missing. Stop the app and start it again with npm run dev." : "The game database could not be opened. The details are in the server log." }, { status: 500 });
}
