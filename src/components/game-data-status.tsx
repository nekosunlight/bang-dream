"use client";

import { CircleAlert, CircleCheck, CircleDashed, LoaderCircle, RefreshCw, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import type { CategoryStatus, GameDataReport } from "../services/game-data.ts";
import { useGameData } from "./game-data-provider.tsx";
import { Button, number } from "./ui.tsx";
import { useWorkspaceState } from "./workspace-provider.tsx";

const show = (value: number | null) => (value === null ? "–" : number(value));

function StateIcon({ category, current, stopped }: { category: CategoryStatus; current: boolean; stopped: boolean }) {
  if (current) return <LoaderCircle size={18} className="animate-spin text-violet" aria-label="In progress" />;
  if (stopped) return <CircleAlert size={18} className="text-danger" aria-label="Could not be downloaded" />;
  if (category.failed === null) return <CircleDashed size={18} className="text-soft" aria-label="Waiting" />;
  return category.failed > 0 ? <CircleAlert size={18} className="text-danger" aria-label="Incomplete" /> : <CircleCheck size={18} className="text-success" aria-label="Complete" />;
}

export function CategoryTable({ report }: { report: GameDataReport }) {
  // A failed import stops at the first category it could not get.
  const stoppedAt = report.status === "FAILED" ? report.categories.find((category) => category.failed === null)?.name : undefined;
  return (
    <div className="relative overflow-x-auto" tabIndex={0} role="region" aria-label="Import categories">
      <table className="w-full min-w-[32rem] text-right tabular-nums">
        <thead className="text-sm text-soft"><tr><th scope="col" className="py-2 text-left font-normal">Category</th>{["Received", "Expected", "Saved", "Failed"].map((title) => <th key={title} scope="col" className="px-2 py-2 font-normal">{title}</th>)}</tr></thead>
        <tbody>
          {report.categories.map((category) => (
            <tr key={category.name} className="border-t border-line align-top">
              <th scope="row" className="py-2 text-left font-normal">
                <span className="flex items-center gap-2"><StateIcon category={category} current={report.currentCategory === category.label} stopped={category.name === stoppedAt} />{category.label}</span>
                {category.withheld.length > 0 && <span className="block pl-6.5 text-sm text-soft">Not public at the source yet: {category.withheld.join(", ")}</span>}
                {category.problems.length > 0 && (
                  <details open className="pl-6.5 text-sm text-danger"><summary>{category.problems.length} {category.problems.length === 1 ? "problem" : "problems"}</summary><ul className="mt-1 max-h-40 list-disc overflow-y-auto pl-4 text-soft">{category.problems.map((text) => <li key={text}>{text}</li>)}</ul></details>
                )}
              </th>
              <td className="px-2 py-2">{show(category.retrieved)}</td><td className="px-2 py-2">{show(category.expected)}</td><td className="px-2 py-2">{show(category.imported)}</td>
              <td className={`px-2 py-2 ${category.failed ? "font-semibold text-danger" : ""}`}>{show(category.failed)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function ImportLog({ report }: { report: GameDataReport }) {
  if (report.logs.length === 0) return null;
  return (
    <details>
      <summary className="inline-block py-1 text-sm text-soft hover:text-ink">Import log</summary>
      <ol className="mt-1 max-h-56 space-y-1 overflow-y-auto rounded-control bg-bg p-3 text-sm">
        {report.logs.map((entry, index) => (
          <li key={index} className={entry.level === "error" ? "text-danger" : entry.level === "warning" ? "text-warning" : "text-soft"}><time dateTime={entry.at} className="tabular-nums">{new Date(entry.at).toLocaleTimeString("en-GB")}</time> {entry.message}</li>
        ))}
      </ol>
    </details>
  );
}

/** Shows the first import, and opens the app when its data is in place. */
export function GameDataGate({ children }: { children: ReactNode }) {
  const { state } = useWorkspaceState();
  const { report, problem, refresh, acceptPartial } = useGameData();
  const [entered, setEntered] = useState<string[]>([]);
  if (state.status !== "ready") return null;
  const { region, importedAt } = state.workspace;
  const saved = importedAt[region] !== null;

  // Data from an earlier import is usable, so a later problem is a notice, not a wall.
  if (entered.includes(region) || (saved && report?.status !== "PARTIAL")) return <>{children}</>;
  if (saved) {
    return <><p className="panel mb-4 flex flex-wrap items-center gap-2 border-warning p-3"><TriangleAlert size={18} className="shrink-0 text-warning" aria-hidden />Some game data is missing. <Link href="/settings#game-data" className="text-violet underline">See what in Settings</Link></p>{children}</>;
  }

  const status = problem ? "FAILED" : report?.status ?? "NOT_INITIALIZED";
  // Accepted data opens the app once it has loaded; without any data there is nothing to wait for.
  const enter = () => (status === "PARTIAL" ? acceptPartial() : setEntered((regions) => [...regions, region]));
  const done = report?.categories.filter((category) => category.failed !== null).length ?? 0;
  const total = report?.categories.length ?? 0;
  const failed = status === "FAILED";
  const name = region === "JP" ? "JP" : "Global";
  const intro = failed ? "Nothing was saved, and your teams and collection are unchanged."
    : status === "PARTIAL" ? "What arrived correctly is saved, and trying again fetches only the incomplete categories. If you continue now, some cards or songs will be missing."
    : "Cards, skills and songs come from the public Haneoka API and are stored on this computer. This happens once and takes under a minute.";
  const title = failed ? `The ${name} game data could not be loaded` : status === "PARTIAL" ? `The ${name} game data is incomplete` : status === "READY" ? "Opening the app" : `Getting the ${name} game data`;

  return (
    <div className="mx-auto max-w-3xl py-4 sm:py-10">
      <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{title}</h1>
      <p className="mt-2 max-w-prose text-soft">{intro}</p>

      {!failed && status !== "PARTIAL" && (
        <div className="mt-6">
          <div className="mb-2 flex justify-between gap-4" role="status"><span>{report?.currentCategory ?? "Starting"}</span><span className="tabular-nums text-soft">{done} of {total || "–"} categories</span></div>
          <div role="progressbar" aria-label="Import progress" aria-valuemin={0} aria-valuemax={total || 1} aria-valuenow={done} className="h-2.5 overflow-hidden rounded bg-raised"><div className="h-full rounded-r bg-[var(--chart-1)] transition-[width] duration-300" style={{ width: `${total ? (done / total) * 100 : 0}%` }} /></div>
        </div>
      )}
      {(problem || report?.error) && <p role="alert" className="panel mt-6 flex gap-2 border-danger p-4"><CircleAlert size={18} className="mt-0.5 shrink-0 text-danger" aria-hidden />{problem || report?.error}</p>}
      {(failed || status === "PARTIAL") && (
        <div className="mt-6 flex flex-wrap gap-2">
          <Button variant="primary" icon={RefreshCw} onClick={refresh}>Try again</Button>
          <Button onClick={enter}>{status === "PARTIAL" ? "Continue with incomplete data" : "Continue without game data"}</Button>
        </div>
      )}
      {report && !problem && <div className="panel mt-6 space-y-3 p-4 sm:p-5"><CategoryTable report={report} /><ImportLog report={report} /></div>}
    </div>
  );
}

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" }) : "Never");
const STATUS_TEXT = { NOT_INITIALIZED: "Not loaded", INITIALIZING: "Loading for the first time", READY: "Complete", PARTIAL: "Incomplete", FAILED: "Could not be loaded" };

/** The same information on the Settings page. */
export function GameDataDetails() {
  const { report, problem, busy, refresh } = useGameData();
  return (
    <div className="space-y-4">
      <p className="text-soft">Loaded automatically from the public Haneoka API and checked again in the background. Your levels, ownership and teams are never changed by an update.</p>
      {(problem || report?.error) && <p role="alert" className="text-danger">{problem || report?.error}</p>}
      {report && (
        <>
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5">
            <dt className="text-soft">Status</dt><dd className={report.status === "READY" ? "text-success" : report.status === "PARTIAL" || report.status === "FAILED" ? "text-warning" : ""}>{busy ? `${STATUS_TEXT[report.status]}, checking ${report.currentCategory ?? ""}` : STATUS_TEXT[report.status]}</dd>
            <dt className="text-soft">Last complete import</dt><dd>{when(report.lastSuccessAt)}</dd>
            <dt className="text-soft">Last check</dt><dd>{when(report.lastCheckedAt)}</dd>
            <dt className="text-soft">Data version</dt><dd>{report.sourceVersion ?? "None"}</dd>
          </dl>
          <CategoryTable report={report} />
          <ImportLog report={report} />
        </>
      )}
      <Button icon={RefreshCw} disabled={busy} onClick={refresh}>{busy ? "Checking" : report?.status === "PARTIAL" || report?.status === "FAILED" ? "Try again" : "Check for changes now"}</Button>
      <p className="text-sm text-soft">For personal, non-commercial use. Do not publish an export that contains game data.</p>
    </div>
  );
}
