"use client";

import { Download, RotateCcw, Sparkles, Upload } from "lucide-react";
import { useRef, useState, type ChangeEvent } from "react";
import type { Region } from "../../services/team-validation.ts";
import { readWorkspace } from "../../services/workspace-file.ts";
import { deriveAll } from "../../services/catalog.ts";
import { addExample, BANDS, emptyWorkspace, parseInteger, REGIONS } from "../../services/workspace.ts";
import { useDisplay, type Theme } from "../display.tsx";
import { ImportButton } from "../import-button.tsx";
import { download, PageHeader } from "../shell.tsx";
import { Button, Panel, Segmented, TextField, Toggle } from "../ui.tsx";
import { useWorkspace } from "../workspace-provider.tsx";

const MAX_LEVELS = 1000;

export function SettingsPage() {
  const { workspace, region, update, replace, notify } = useWorkspace();
  const { theme, reduceMotion, set } = useDisplay();
  const [problem, setProblem] = useState("");
  const file = useRef<HTMLInputElement>(null);

  const importFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const chosen = event.target.files?.[0];
    event.target.value = "";
    if (!chosen) return;
    setProblem("");
    try {
      const next = readWorkspace(await chosen.text());
      if (!window.confirm(`Replace everything here with ${chosen.name}? It has ${next.cards.length} cards, ${next.snapshots.length} Snapshots, ${next.songs.length} songs and ${next.teams.length} teams.`)) return;
      replace(next);
      notify("Import finished");
    } catch (error) {
      setProblem(`${chosen.name} was not imported. ${error instanceof Error ? error.message : String(error)}`);
    }
  };

  return (
    <>
      <PageHeader title="Settings" subtitle="Region, display and the data kept in this browser." />
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Panel title="Profile and region">
          <div className="space-y-5">
            <TextField label="Profile name" maxLength={40} value={workspace.profileName} onText={(profileName) => update((w) => ({ ...w, profileName }))} />
            <div><p className="mb-1 text-sm text-soft">Region</p><Segmented<Region> label="Region" value={region} options={REGIONS} onValue={(value) => update((w) => ({ ...w, region: value }))} /><p className="mt-2 text-sm text-soft">Global and JP have separate cards, songs and teams. Nothing moves between them.</p></div>
          </div>
        </Panel>
        <Panel title="Display">
          <div className="space-y-5">
            <div><p className="mb-1 text-sm text-soft">Theme</p><Segmented<Theme> label="Theme" value={theme} options={[{ value: "dark", label: "Dark" }, { value: "light", label: "Light" }]} onValue={(value) => set({ theme: value })} /></div>
            <Toggle label="Reduce motion" checked={reduceMotion} onChecked={(value) => set({ reduceMotion: value })} />
          </div>
        </Panel>
        <div id="band-items" className="scroll-mt-20">
          <Panel title={`Account bonuses, ${region === "JP" ? "JP" : "Global"}`} tip="Band Items: each item level adds 0.1% to all three stats of that band's members. Five items at Lv.10 are 50 levels, or 5%.">
            <div key={region} className="grid gap-3 sm:grid-cols-2">{BANDS.map((band) => <BandLevel key={band} band={band} />)}</div>
            <p className="mt-3 text-sm text-soft">Add up the levels of a band's five items. Blank means not set.</p>
            <div key={`rank-${region}`} className="mt-5 border-t border-line pt-4"><TotalRank /></div>
          </Panel>
        </div>
        <Panel title="Card data">
          <p className="mb-4 text-soft">Downloads all cards, Snapshots and songs of this region from the public Haneoka API to this browser. Your levels, ownership and teams are kept. {workspace.importedAt[region] ? `Last import: ${new Date(workspace.importedAt[region]).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}.` : "Not imported yet."}</p>
          <ImportButton variant="primary" />
          <p className="mt-4 text-sm text-soft">For personal, non-commercial use. Do not publish an export that contains imported data.</p>
        </Panel>
        <Panel title="Your data">
          <p className="mb-4 text-soft">Your data is stored only in this browser. Clearing site data deletes it, so keep an export.</p>
          <input ref={file} type="file" accept="application/json,.json" className="hidden" onChange={importFile} aria-label="Import file" />
          <div className="flex flex-wrap gap-2">
            <Button icon={Download} onClick={() => download(`our-notes-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(workspace, null, 2))}>Export</Button>
            <Button icon={Upload} onClick={() => file.current?.click()}>Import</Button>
            <Button icon={Sparkles} onClick={() => { update(addExample); notify("Example added and opened in Team Builder"); }}>Add published example</Button>
            <Button variant="danger" icon={RotateCcw} onClick={() => { if (window.confirm("Erase all cards, songs and teams in both regions? This cannot be undone.")) { replace(emptyWorkspace()); notify("All data erased"); } }}>Erase all</Button>
          </div>
          {problem && <p role="alert" className="mt-4 break-words text-danger">{problem}</p>}
        </Panel>
        <Panel title="About" className="lg:col-span-2">
          <dl className="grid gap-x-8 gap-y-3 sm:grid-cols-[auto_1fr]">
            <dt className="text-soft">Version</dt><dd>{process.env.NEXT_PUBLIC_APP_VERSION}</dd>
            <dt className="text-soft">Total Power and note scores</dt><dd>Match the worked examples in the <a className="text-violet underline" href="https://haneoka.com/en/guides/">Haneoka guides</a>. Not yet compared with the game itself.</dd>
            <dt className="text-soft">Song scores</dt><dd>Estimates only. GEKISO, LUCK RUSH and conditional skills are not included.</dd>
            <dt className="text-soft">Best-team search</dt><dd>Not available yet. Teams are built by hand.</dd>
            <dt className="text-soft">Affiliation</dt><dd>An unofficial fan project. It is not connected to the makers of the game and contains no game artwork.</dd>
          </dl>
        </Panel>
      </div>
    </>
  );
}

function TotalRank() {
  const { workspace, region, update } = useWorkspace();
  const saved = workspace.totalCharacterRank[region];
  const [text, setText] = useState(saved === null ? "" : String(saved));
  const wrong = text.trim() !== "" && parseInteger(text) === null;
  return (
    <TextField label="Total Character Rank" hint="The ranks of all your characters added together. It adds a few points to every imported card." inputMode="numeric" placeholder="Not set" value={text} error={wrong ? "Whole number only" : undefined} onText={(next) => {
      setText(next);
      const parsed = next.trim() ? parseInteger(next) : null;
      if (next.trim() && parsed === null) return; // keep the last good value
      update((w) => deriveAll({ ...w, totalCharacterRank: { ...w.totalCharacterRank, [region]: parsed } }));
    }} />
  );
}

function BandLevel({ band }: { band: string }) {
  const { workspace, region, update } = useWorkspace();
  const level = workspace.bandItemLevels[region][band] ?? null;
  const [text, setText] = useState(level === null ? "" : String(level));
  const value = parseInteger(text);
  const wrong = text.trim() !== "" && (value === null || value > MAX_LEVELS);
  return (
    <TextField label={band} inputMode="numeric" placeholder="Not set" value={text} error={wrong ? `Whole number up to ${MAX_LEVELS}` : undefined} onText={(next) => {
      setText(next);
      const parsed = next.trim() ? parseInteger(next) : null;
      if (next.trim() && (parsed === null || parsed > MAX_LEVELS)) return; // keep the last good value
      update((w) => ({ ...w, bandItemLevels: { ...w.bandItemLevels, [region]: { ...w.bandItemLevels[region], [band]: parsed } } }));
    }} />
  );
}
