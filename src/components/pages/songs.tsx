"use client";

import { Music2, Pencil, Plus, Save, SearchX, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { missingChartData } from "../../services/team-analysis.ts";
import {
  ATTRIBUTES, BANDS, DIFFICULTIES, formatTime, newId, parseInteger, parseList, parseTime, putRecord, removeSong, teamsUsing,
  type Attribute, type ChartRecord, type Difficulty, type SongRecord,
} from "../../services/workspace.ts";
import { AttributeMark } from "../game.tsx";
import { ImportButton } from "../import-button.tsx";
import { PageHeader } from "../shell.tsx";
import { Button, Dialog, EmptyState, focusFirstError, IconButton, number, Panel, Segmented, Select, TextField } from "../ui.tsx";
import { useWorkspace } from "../workspace-provider.tsx";

export function Songs() {
  const { songs } = useWorkspace();
  const [query, setQuery] = useState("");
  const [attribute, setAttribute] = useState("");
  const [difficulty, setDifficulty] = useState<Difficulty>("Expert");
  const [editing, setEditing] = useState<SongRecord | "new" | null>(null);
  const words = query.trim().toLowerCase();
  const shown = songs.filter((song) => (!words || `${song.title} ${song.band}`.toLowerCase().includes(words)) && (!attribute || song.attribute === attribute)).sort((a, b) => a.title.localeCompare(b.title));
  const show = (value: number | null | undefined) => (value == null ? <span className="text-soft">Unknown</span> : number(value));

  return (
    <>
      <PageHeader title="Songs & Charts" subtitle="Song Types, tags and note counts used for bonuses and score estimates.">
        <Button variant="primary" icon={Plus} onClick={() => setEditing("new")}>Add song</Button>
      </PageHeader>
      <Panel>
        {songs.length === 0 ? (
          <EmptyState icon={Music2} title="No songs yet" actions={<><ImportButton variant="primary" /><Button icon={Plus} onClick={() => setEditing("new")}>Add song</Button></>}>A song's Type is enough to calculate its power bonus. Add a chart's numbers to estimate a score.</EmptyState>
        ) : (
          <>
            <div className="mb-4 grid items-end gap-2 sm:grid-cols-[2fr_1fr_auto]">
              <TextField label="Search" type="search" placeholder="Title or band" value={query} onText={setQuery} />
              <Select label="Type" value={attribute} options={ATTRIBUTES} blank="All Types" onValue={setAttribute} />
              <Segmented label="Difficulty" value={difficulty} options={DIFFICULTIES.map((value) => ({ value, label: value }))} onValue={setDifficulty} />
            </div>
            {shown.length === 0 ? <EmptyState icon={SearchX} title="No songs match">Change the search or Type to see more.</EmptyState> : (
              <div className="relative overflow-x-auto" tabIndex={0} role="region" aria-label="Songs">
                <table className="w-full min-w-[46rem] text-left">
                  <thead className="text-sm text-soft"><tr>{["Song", "Type", "Length", `${difficulty} level`, "Notes", "Ticks and traces", "Score estimate"].map((heading, index) => <th key={heading} scope="col" className={`px-2 py-2 font-normal ${index >= 2 && index <= 5 ? "text-right" : ""}`}>{heading}</th>)}<th><span className="sr-only">Edit</span></th></tr></thead>
                  <tbody>
                    {shown.map((song) => {
                      const chart = song.charts.find((item) => item.difficulty === difficulty);
                      const missing = chart ? missingChartData(chart) : `No ${difficulty} chart`;
                      return (
                        <tr key={song.id} className="border-t border-line hover:bg-raised/50">
                          <th scope="row" className="px-2 py-2.5 font-semibold">{song.title}<span className="block text-sm font-normal text-soft">{song.band || "Band not entered"}</span></th>
                          <td className="px-2">{song.attribute ? <AttributeMark attribute={song.attribute} /> : <span className="text-soft">Unknown</span>}</td>
                          <td className="px-2 text-right tabular-nums">{song.lengthMs === null ? <span className="text-soft">Unknown</span> : formatTime(song.lengthMs)}</td>
                          <td className="px-2 text-right tabular-nums">{show(chart?.level)}</td>
                          <td className="px-2 text-right tabular-nums">{show(chart?.noteCount)}</td>
                          <td className="px-2 text-right tabular-nums">{show(chart?.tenthNotes)}</td>
                          <td className={`px-2 text-sm ${missing ? "text-soft" : "text-success"}`}>{missing ?? "Ready"}</td>
                          <td className="px-1 text-right"><IconButton label={`Edit ${song.title}`} icon={Pencil} className="inline-grid" onClick={() => setEditing(song)} /></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </Panel>
      {editing && <SongForm song={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </>
  );
}

function SongForm({ song, onClose }: { song: SongRecord | null; onClose: () => void }) {
  const { workspace, region, update, notify } = useWorkspace();
  const text = (value: number | null | undefined) => (value == null ? "" : String(value));
  const [form, setForm] = useState(() => ({
    title: song?.title ?? "", band: song?.band ?? "", attribute: song?.attribute ?? "", tags: song?.tags.join(", ") ?? "", length: song?.lengthMs == null ? "" : formatTime(song.lengthMs),
    skillTimes: song?.skillTimesMs.map(formatTime).join(", ") ?? "", note: song?.note ?? "",
    charts: DIFFICULTIES.map((difficulty) => { const chart = song?.charts.find((item) => item.difficulty === difficulty); return { difficulty, level: text(chart?.level), noteCount: text(chart?.noteCount), tenthNotes: text(chart?.tenthNotes) }; }),
  }));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = (change: Partial<typeof form>) => setForm((current) => ({ ...current, ...change }));

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const found: Record<string, string> = {};
    if (!form.title.trim()) found.title = "Enter a title";
    const lengthMs = form.length.trim() ? parseTime(form.length) : null;
    if (form.length.trim() && !lengthMs) found.length = "Such as 1:52";
    const times = parseList(form.skillTimes).map(parseTime);
    if (times.some((time) => time === null)) found.skillTimes = "Such as 0:30.3, 0:41.7";
    else if (times.length > 5) found.skillTimes = "A song has five skill activations at most";
    else if (lengthMs && times.some((time) => time! > lengthMs)) found.skillTimes = "One of these is after the end of the song";
    const charts = form.charts.flatMap((chart): ChartRecord[] => {
      const read = (key: "level" | "noteCount" | "tenthNotes", min: number) => {
        if (!chart[key].trim()) return null;
        const value = parseInteger(chart[key]);
        if (value === null || value < min) { found[`${chart.difficulty}.${key}`] = "Whole number"; return null; }
        return value;
      };
      const record = { difficulty: chart.difficulty, level: read("level", 1), noteCount: read("noteCount", 1), tenthNotes: read("tenthNotes", 0) };
      if (record.noteCount !== null && record.tenthNotes !== null && record.tenthNotes > record.noteCount) found[`${chart.difficulty}.tenthNotes`] = "More than all notes";
      return record.level === null && record.noteCount === null && record.tenthNotes === null ? [] : [record];
    });
    setErrors(found);
    if (Object.keys(found).length > 0) return focusFirstError(event.currentTarget);
    const record: SongRecord = {
      id: song?.id ?? newId(), gameId: song?.gameId ?? null, region: song?.region ?? region, title: form.title.trim(), band: form.band, attribute: (form.attribute || null) as Attribute | null,
      tags: parseList(form.tags), lengthMs, skillTimesMs: (times as number[]).sort((a, b) => a - b), charts, note: form.note.trim(),
    };
    update((w) => ({ ...w, songs: putRecord(w.songs, record) }));
    notify(`${record.title} saved`);
    onClose();
  };
  const remove = song && (() => {
    const teams = teamsUsing(workspace, song.id);
    if (!window.confirm(teams > 0 ? `Delete ${song.title}? ${teams} ${teams === 1 ? "team uses" : "teams use"} it and will have no song.` : `Delete ${song.title}?`)) return;
    update((w) => removeSong(w, song.id));
    onClose();
  });

  return (
    <Dialog title={song ? `Edit ${song.title}` : "Add song"} onClose={onClose}>
      <form noValidate onSubmit={submit} className="space-y-6">
        <div className="grid gap-3 sm:grid-cols-2">
          <TextField label="Title" value={form.title} error={errors.title} onText={(title) => set({ title })} />
          <Select label="Band" value={form.band} options={BANDS} blank="Not entered" onValue={(band) => set({ band })} />
          <Select label="Type" value={form.attribute} options={ATTRIBUTES} blank="Not entered" onValue={(attribute) => set({ attribute })} />
          <TextField label="Length" placeholder="1:52" value={form.length} error={errors.length} onText={(length) => set({ length })} />
          <TextField label="Tags" hint="Separate with commas. Matched against card tags." value={form.tags} onText={(tags) => set({ tags })} />
          <TextField label="Skill activation times" hint="Up to five, separated by commas." placeholder="0:30.3, 0:41.7" value={form.skillTimes} error={errors.skillTimes} onText={(skillTimes) => set({ skillTimes })} />
        </div>
        <fieldset>
          <legend className="font-semibold">Charts</legend>
          <p className="mb-3 text-sm text-soft">Slide ticks and traces are worth a tenth of a note, so the estimate needs their count. Leave blank what you do not know.</p>
          <div className="space-y-3">
            {form.charts.map((chart, index) => {
              const edit = (change: Partial<typeof chart>) => set({ charts: form.charts.map((item, i) => (i === index ? { ...item, ...change } : item)) });
              return (
                <div key={chart.difficulty} role="group" aria-label={chart.difficulty} className="grid grid-cols-3 gap-2 sm:grid-cols-[5rem_1fr_1fr_1fr] sm:items-start">
                  <span className="col-span-3 font-semibold sm:col-span-1 sm:pt-8">{chart.difficulty}</span>
                  <TextField label="Level" inputMode="numeric" value={chart.level} error={errors[`${chart.difficulty}.level`]} onText={(level) => edit({ level })} />
                  <TextField label="All notes" inputMode="numeric" value={chart.noteCount} error={errors[`${chart.difficulty}.noteCount`]} onText={(noteCount) => edit({ noteCount })} />
                  <TextField label="Ticks, traces" inputMode="numeric" value={chart.tenthNotes} error={errors[`${chart.difficulty}.tenthNotes`]} onText={(tenthNotes) => edit({ tenthNotes })} />
                </div>
              );
            })}
          </div>
        </fieldset>
        {song?.gameId != null && <p className="text-sm text-soft">Imported song. Updating card data replaces everything here except the skill activation times and note.</p>}
        <TextField label="Note or source (optional)" value={form.note} onText={(note) => set({ note })} />
        <div className="flex justify-between gap-2 border-t border-line pt-4">
          {remove ? <Button variant="danger" icon={Trash2} onClick={remove}>Delete</Button> : <span />}
          <Button type="submit" variant="primary" icon={Save}>Save song</Button>
        </div>
      </form>
    </Dialog>
  );
}
