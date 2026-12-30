"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { Region } from "../services/team-validation.ts";
import { readWorkspace } from "../services/workspace-file.ts";
import { emptyWorkspace, type TeamRecord, type Workspace } from "../services/workspace.ts";

const KEY = "our-notes-workspace";

type State =
  | { status: "loading" }
  | { status: "ready"; workspace: Workspace }
  /** Stored data exists but cannot be read. It is left untouched until the player decides. */
  | { status: "damaged"; message: string; raw: string };

interface Value {
  state: State;
  update: (change: (workspace: Workspace) => Workspace) => void;
  replace: (workspace: Workspace) => void;
  /** False when the browser refuses to store data. */
  stored: boolean;
  notice: string;
  notify: (message: string) => void;
}

const Context = createContext<Value | null>(null);

function load(): State {
  let raw: string | null = null;
  try { raw = localStorage.getItem(KEY); } catch { /* storage blocked: start empty, `stored` turns false on save */ }
  if (raw === null) return { status: "ready", workspace: emptyWorkspace() };
  try {
    return { status: "ready", workspace: readWorkspace(raw) };
  } catch (error) {
    return { status: "damaged", raw, message: error instanceof Error ? error.message : String(error) };
  }
}

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>({ status: "loading" });
  const [stored, setStored] = useState(true);
  const [notice, setNotice] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const written = useRef<string | null>(null);

  useEffect(() => {
    setState(load());
    // Another tab saved: take its version instead of overwriting it with an older one.
    const onStorage = (event: StorageEvent) => {
      if (event.key === KEY && event.newValue !== written.current) setState(load());
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  useEffect(() => {
    if (state.status !== "ready") return;
    const text = JSON.stringify(state.workspace);
    try {
      if (localStorage.getItem(KEY) !== text) localStorage.setItem(KEY, text);
      written.current = text;
      setStored(true);
    } catch {
      setStored(false);
    }
  }, [state]);

  const update = useCallback((change: (workspace: Workspace) => Workspace) => {
    setState((current) => (current.status === "ready" ? { status: "ready", workspace: change(current.workspace) } : current));
  }, []);
  const replace = useCallback((workspace: Workspace) => setState({ status: "ready", workspace }), []);
  const notify = useCallback((message: string) => {
    clearTimeout(timer.current);
    setNotice(message);
    timer.current = setTimeout(() => setNotice(""), 4000);
  }, []);

  return <Context value={{ state, update, replace, stored, notice, notify }}>{children}</Context>;
}

export function useWorkspaceState(): Value {
  const value = useContext(Context);
  if (!value) throw new Error("useWorkspaceState needs WorkspaceProvider");
  return value;
}

/** For pages: the shell only renders them once the workspace is ready. */
export function useWorkspace() {
  const { state, update, replace, notify } = useWorkspaceState();
  if (state.status !== "ready") throw new Error("Workspace is not ready");
  const { workspace } = state;
  const region: Region = workspace.region;
  const inRegion = <T extends { region: Region }>(items: readonly T[]) => items.filter((item) => item.region === region);
  const updateTeam = (change: (team: TeamRecord) => TeamRecord) =>
    update((current) => ({ ...current, drafts: { ...current.drafts, [current.region]: change(current.drafts[current.region]) } }));
  return {
    workspace, region, team: workspace.drafts[region], update, replace, updateTeam, notify,
    cards: inRegion(workspace.cards), snapshots: inRegion(workspace.snapshots), songs: inRegion(workspace.songs), teams: inRegion(workspace.teams),
  };
}
