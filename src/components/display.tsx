"use client";

// Theme and motion live outside the workspace: they belong to this browser, not to the team data.
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

export type Theme = "dark" | "light";
interface Display { theme: Theme; reduceMotion: boolean }
const KEY = "our-notes-display";
const Context = createContext<Display & { set: (change: Partial<Display>) => void } | null>(null);

/** Runs before first paint so the page never flashes the wrong theme. */
export const DISPLAY_SCRIPT = `try{var d=JSON.parse(localStorage.getItem("${KEY}")||"{}"),r=document.documentElement;if(d.theme==="light")r.dataset.theme="light";if(d.reduceMotion===true)r.dataset.motion="reduced"}catch(e){}`;

export function DisplayProvider({ children }: { children: ReactNode }) {
  const [display, setDisplay] = useState<Display>({ theme: "dark", reduceMotion: false });
  useEffect(() => {
    const { theme, motion } = document.documentElement.dataset;
    setDisplay({ theme: theme === "light" ? "light" : "dark", reduceMotion: motion === "reduced" });
  }, []);
  const set = (change: Partial<Display>) => {
    const next = { ...display, ...change };
    document.documentElement.dataset.theme = next.theme;
    document.documentElement.dataset.motion = next.reduceMotion ? "reduced" : "";
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* applies to this visit only */ }
    setDisplay(next);
  };
  return <Context value={{ ...display, set }}>{children}</Context>;
}

export function useDisplay() {
  const value = useContext(Context);
  if (!value) throw new Error("useDisplay needs DisplayProvider");
  return value;
}
