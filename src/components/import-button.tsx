"use client";

import { DownloadCloud, LoaderCircle } from "lucide-react";
import { useState } from "react";
import { applyImport, type CatalogImport } from "../services/catalog.ts";
import { Button } from "./ui.tsx";
import { useWorkspace } from "./workspace-provider.tsx";

/** Downloads every card, Snapshot and song of the current region. */
export function ImportButton({ variant = "secondary" }: { variant?: "primary" | "secondary" }) {
  const { workspace, region, update, notify } = useWorkspace();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [skipped, setSkipped] = useState<string[]>([]);

  const run = async () => {
    setBusy(true);
    setProblem("");
    setSkipped([]);
    try {
      const response = await fetch("/api/import", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ region }) });
      const result = (await response.json().catch(() => ({ error: `The app answered ${response.status}` }))) as CatalogImport | { error: string };
      if ("error" in result) throw new Error(result.error);
      update((w) => applyImport(w, result, new Date().toISOString()));
      setSkipped(result.skipped);
      notify(`Imported ${result.cards.length} cards, ${result.snapshots.length} Snapshots and ${result.songs.length} songs`);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="text-left">
      <Button variant={variant} disabled={busy} onClick={run}>
        {busy ? <LoaderCircle size={18} className="animate-spin" aria-hidden /> : <DownloadCloud size={18} aria-hidden />}
        {busy ? "Importing, about 10 seconds" : workspace.importedAt[region] ? "Update card data" : "Import card data"}
      </Button>
      {problem && <p role="alert" className="mt-2 max-w-md text-sm text-danger">Nothing was changed. {problem}</p>}
      {skipped.length > 0 && (
        <details className="mt-2 max-w-md text-sm text-warning">
          <summary>{skipped.length} {skipped.length === 1 ? "record was" : "records were"} left out</summary>
          <ul className="mt-1 max-h-48 list-disc overflow-y-auto pl-5 text-soft">{skipped.map((text) => <li key={text}>{text}</li>)}</ul>
        </details>
      )}
    </div>
  );
}
