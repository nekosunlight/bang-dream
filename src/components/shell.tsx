"use client";

import { BarChart3, Download, LayoutDashboard, Library, Menu, Moon, Music2, RotateCcw, Settings, Sun, TriangleAlert, UserRound, UsersRound, X, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import type { Region } from "../services/team-validation.ts";
import { emptyWorkspace, REGIONS } from "../services/workspace.ts";
import { useDisplay } from "./display.tsx";
import { GameDataGate } from "./game-data-status.tsx";
import { Button, IconButton, Segmented } from "./ui.tsx";
import { useWorkspaceState } from "./workspace-provider.tsx";

const NAV: { href: string; label: string; icon: LucideIcon }[] = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/team-builder", label: "Team Builder", icon: UsersRound },
  { href: "/cards", label: "Card Collection", icon: Library },
  { href: "/songs", label: "Songs & Charts", icon: Music2 },
  { href: "/skills", label: "Skill Analysis", icon: BarChart3 },
  { href: "/settings", label: "Settings", icon: Settings },
];

export function download(name: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  Object.assign(document.createElement("a"), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function RegionSwitch() {
  const { state, update } = useWorkspaceState();
  if (state.status !== "ready") return null;
  return <Segmented<Region> label="Region" value={state.workspace.region} options={REGIONS} onValue={(region) => update((w) => ({ ...w, region }))} />;
}

function Logo() {
  return (
    <span className="flex items-center gap-2.5">
      <span aria-hidden className="flex h-7 items-end gap-[3px]">
        {[12, 20, 28, 20, 12].map((height, index) => <span key={index} className={`w-1 rounded-sm ${index === 2 ? "bg-violet" : "bg-violet/45"}`} style={{ height }} />)}
      </span>
      <span className="text-lg font-bold leading-none tracking-tight">Our Notes</span>
    </span>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const { state, stored, notice } = useWorkspaceState();
  const profile = state.status === "ready" ? state.workspace.profileName : "";
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <div className="lg:pl-60">
      <a href="#main" className="sr-only z-50 rounded-control bg-violet px-3 py-2 text-on-violet focus:not-sr-only focus:fixed focus:left-3 focus:top-3">Skip to content</a>
      <div className="sticky top-0 z-20 flex items-center justify-between border-b border-line bg-sidebar px-4 py-2 lg:hidden">
        <Logo />
        <IconButton label="Open menu" icon={Menu} aria-expanded={open} onClick={() => setOpen(true)} />
      </div>
      {open && <div aria-hidden className="fixed inset-0 z-30 bg-black/60 lg:hidden" onClick={() => setOpen(false)} />}

      <aside className={`fixed inset-y-0 left-0 z-40 flex w-60 flex-col border-r border-line bg-sidebar p-3 transition-[translate,visibility] duration-200 lg:visible lg:translate-x-0 ${open ? "visible translate-x-0" : "invisible -translate-x-full"}`}>
        <div className="flex items-center justify-between px-2 pb-5 pt-2">
          <Logo />
          <span className="lg:hidden"><IconButton label="Close menu" icon={X} onClick={() => setOpen(false)} /></span>
        </div>
        <nav aria-label="Main" className="space-y-1 overflow-y-auto">
          {NAV.map(({ href, label, icon: Icon }) => {
            const active = path === href;
            return (
              <Link key={href} href={href} aria-current={active ? "page" : undefined}
                className={`flex min-h-11 items-center gap-3 rounded-control px-3 ${active ? "bg-linear-to-r from-violet-deep/55 to-violet/10 font-semibold text-ink" : "text-soft hover:bg-raised hover:text-ink"}`}>
                <Icon size={20} aria-hidden className={active ? "text-ink" : ""} />{label}
              </Link>
            );
          })}
        </nav>
        <div className="mt-auto space-y-3 border-t border-line pt-3">
          <RegionSwitch />
          <Link href="/settings" className="flex min-h-11 items-center gap-3 rounded-control px-2 hover:bg-raised">
            <span className="grid size-8 place-items-center rounded-full bg-raised text-violet"><UserRound size={18} aria-hidden /></span>
            <span className="min-w-0"><span className="block truncate">{profile || "Local profile"}</span><span className="block text-sm text-soft">Saved in this browser</span></span>
          </Link>
        </div>
      </aside>

      <main id="main" tabIndex={-1} className="mx-auto max-w-[92rem] px-4 py-6 outline-none sm:px-6 lg:px-8">
        {!stored && <p role="alert" className="panel mb-4 flex items-center gap-2 border-warning p-3"><TriangleAlert size={18} className="shrink-0 text-warning" aria-hidden />This browser is not saving data. Export it from Settings before you close the page.</p>}
        {state.status === "loading" && <Loading />}
        {state.status === "damaged" && <Damaged message={state.message} raw={state.raw} />}
        {state.status === "ready" && <GameDataGate>{children}</GameDataGate>}
      </main>
      <div role="status" className={`fixed bottom-5 right-5 z-50 max-w-sm rounded-control border border-violet bg-raised px-4 py-3 shadow-lg transition-opacity ${notice ? "opacity-100" : "pointer-events-none opacity-0"}`}>{notice}</div>
    </div>
  );
}

function Loading() {
  return (
    <div aria-busy="true" aria-label="Loading your data" className="space-y-4">
      <div className="skeleton h-12 w-64" /><div className="skeleton h-64" /><div className="skeleton h-40" />
    </div>
  );
}

function Damaged({ message, raw }: { message: string; raw: string }) {
  const { replace } = useWorkspaceState();
  return (
    <div role="alert" className="panel mx-auto mt-12 max-w-xl space-y-4 border-danger p-6">
      <h1 className="text-xl font-semibold">Your saved data could not be read</h1>
      <p className="text-soft">Nothing has been changed. Download a copy first, then start again with an empty workspace.</p>
      <p className="break-words rounded-control bg-bg p-3 text-sm">{message}</p>
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" icon={Download} onClick={() => download("our-notes-damaged.json", raw)}>Download copy</Button>
        <Button variant="danger" icon={RotateCcw} onClick={() => { if (window.confirm("Erase the saved data and start empty?")) replace(emptyWorkspace()); }}>Start empty</Button>
      </div>
    </div>
  );
}

export function PageHeader({ title, subtitle, children }: { title: string; subtitle: string; children?: ReactNode }) {
  const { theme, set } = useDisplay();
  const next = theme === "dark" ? "light" : "dark";
  return (
    <header className="mb-5 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
      <div>
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{title}</h1>
        <p className="mt-1 text-soft">{subtitle}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <RegionSwitch />
        <IconButton label={`Use ${next} theme`} icon={theme === "dark" ? Sun : Moon} onClick={() => set({ theme: next })} />
        {children}
      </div>
    </header>
  );
}
