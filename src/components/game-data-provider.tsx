"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { applyImport, type CatalogImport } from "../services/catalog.ts";
import type { GameDataReport } from "../services/game-data.ts";
import { useWorkspaceState } from "./workspace-provider.tsx";

const BUSY_MS = 1000;
const IDLE_MS = 60_000;

interface Value {
  report: GameDataReport | null;
  /** The app's own server did not answer, or could not use its database. */
  problem: string;
  busy: boolean;
  /** Retry after a failure, or check for changes now. */
  refresh: () => Promise<void>;
  /** The player chose to go on although the first import is incomplete. */
  acceptPartial: () => void;
}

const Context = createContext<Value | null>(null);

async function ask<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init).catch(() => null);
  if (!response) throw new Error("The app's server is not answering. Check that it is still running.");
  const body = (await response.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!response.ok || !body) throw new Error(body?.error ?? `The app's server answered ${response.status}`);
  return body;
}

/** Follows the server's import and copies finished game data into the player's workspace. */
export function GameDataProvider({ children }: { children: ReactNode }) {
  const { state, update } = useWorkspaceState();
  const region = state.status === "ready" ? state.workspace.region : null;
  const applied = state.status === "ready" ? state.workspace.importedAt[state.workspace.region] : null;
  const [report, setReport] = useState<GameDataReport | null>(null);
  const [problem, setProblem] = useState("");
  const [tick, setTick] = useState(0);
  const [accepted, setAccepted] = useState<string[]>([]);
  const loading = useRef<string | null>(null);

  useEffect(() => {
    if (!region) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      let next = IDLE_MS;
      try {
        const answer = await ask<GameDataReport>(`/api/game-data?region=${region}`);
        if (stopped) return;
        setReport(answer);
        setProblem("");
        if (answer.currentCategory !== null || answer.status === "INITIALIZING" || answer.status === "NOT_INITIALIZED") next = BUSY_MS;
      } catch (error) {
        if (stopped) return;
        setProblem(error instanceof Error ? error.message : String(error));
        next = 5000;
      }
      timer = setTimeout(poll, next);
    };
    void poll();
    return () => { stopped = true; clearTimeout(timer); };
  }, [region, tick]);

  const current = report?.region === region ? report : null;
  // Incomplete data is not used for the first time until the player agrees to it.
  const usable = current?.status !== "PARTIAL" || applied !== null || accepted.includes(current.region);
  const version = usable ? current?.dataUpdatedAt ?? null : null;
  useEffect(() => {
    const key = `${region} ${version}`;
    if (!region || !version || version === applied || loading.current === key) return;
    loading.current = key;
    ask<{ dataUpdatedAt: string; catalog: CatalogImport }>(`/api/game-data/catalog?region=${region}`)
      .then((answer) => update((workspace) => applyImport(workspace, answer.catalog, answer.dataUpdatedAt)))
      .catch((error: unknown) => setProblem(error instanceof Error ? error.message : String(error)))
      .finally(() => { loading.current = null; });
  }, [region, version, applied, update]);

  const refresh = useCallback(async () => {
    try {
      await ask("/api/game-data", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ region }) });
      await new Promise((resolve) => setTimeout(resolve, 300));
      setTick((n) => n + 1);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
    }
  }, [region]);

  const acceptPartial = useCallback(() => { if (region) setAccepted((regions) => [...regions, region]); }, [region]);

  return <Context value={{ report: current, problem, busy: current?.currentCategory != null || current?.status === "INITIALIZING", refresh, acceptPartial }}>{children}</Context>;
}

export function useGameData(): Value {
  const value = useContext(Context);
  if (!value) throw new Error("useGameData needs GameDataProvider");
  return value;
}
