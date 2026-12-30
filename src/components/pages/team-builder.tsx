"use client";

import { FilePlus2, Plus, Save, UsersRound } from "lucide-react";
import { useState } from "react";
import { analyzeTeam, teamIssues, whyNotCard } from "../../services/team-analysis.ts";
import { LEADER_POSITION, MAX_TEAM_SIZE } from "../../services/team-validation.ts";
import { addExample, DIFFICULTIES, emptyTeam, saveTeam, setCard, type CardRecord, type Difficulty } from "../../services/workspace.ts";
import { CardBrowser } from "../card-browser.tsx";
import { CardForm } from "../card-form.tsx";
import { ImportButton } from "../import-button.tsx";
import { PageHeader } from "../shell.tsx";
import { SelectedMember, TeamStage } from "../team-stage.tsx";
import { TeamAnalytics, TeamSummary } from "../team-summary.tsx";
import { Button, EmptyState, Panel, Select, TextField } from "../ui.tsx";
import { useWorkspace } from "../workspace-provider.tsx";

export function TeamBuilder() {
  const { workspace, region, team, teams, cards, songs, update, updateTeam, notify } = useWorkspace();
  const [selected, setSelected] = useState(LEADER_POSITION);
  const [editing, setEditing] = useState<CardRecord | "new" | null>(null);
  const analysis = analyzeTeam(workspace, team);
  const saved = teams.find((item) => item.id === team.id);
  const empty = team.slots.every((slot) => slot.cardId === null);
  const changed = saved ? JSON.stringify(saved) !== JSON.stringify(team) : !empty;
  const occupant = analysis.cards[selected - 1] ?? null;

  const open = (next: typeof team) => {
    if (changed && !window.confirm(`${team.name || "This team"} has changes that are not saved. Leave them?`)) return;
    updateTeam(() => next);
    setSelected(LEADER_POSITION);
  };
  const save = () => {
    const name = team.name.trim();
    if (!name) return notify("Give the team a name first");
    if (teamIssues(workspace, team).length > 0) return notify("Fix the problems in Team Summary before saving");
    update((w) => saveTeam(w, { ...team, name }, analysis.complete ? analysis.power!.total : null, new Date().toISOString()));
    notify(`${name} saved`);
  };
  const place = (card: CardRecord) => {
    updateTeam((current) => setCard(current, selected, card.id));
    if (occupant) return;
    const next = team.slots.findIndex((slot, index) => slot.cardId === null && index !== selected - 1);
    if (next !== -1) setSelected(next + 1);
  };

  return (
    <>
      <PageHeader title="Team Builder" subtitle="Build, compare and optimize your live performance.">
        <Button variant="primary" icon={Save} disabled={empty || !changed} onClick={save}>{saved && !changed ? "Saved" : "Save Team"}</Button>
      </PageHeader>

      <div className="mb-4 grid grid-cols-2 items-end gap-2 lg:grid-cols-[1.3fr_1.3fr_1.3fr_0.8fr_auto]">
        <TextField label="Team name" value={team.name} maxLength={60} onText={(name) => updateTeam((current) => ({ ...current, name }))} />
        <Select label="Open a saved team" value={saved ? team.id : ""} blank={teams.length > 0 ? "Not saved yet" : "No saved teams"} disabled={teams.length === 0} options={teams.map((item) => ({ value: item.id, label: item.name }))} onValue={(id) => { const next = teams.find((item) => item.id === id); if (next) open(next); }} />
        <Select label="Song" value={team.songId ?? ""} blank="No song" options={songs.map((song) => ({ value: song.id, label: song.title }))} onValue={(id) => updateTeam((current) => ({ ...current, songId: id || null }))} />
        <Select label="Difficulty" value={team.difficulty} options={DIFFICULTIES} onValue={(difficulty) => updateTeam((current) => ({ ...current, difficulty: difficulty as Difficulty }))} />
        <Button icon={FilePlus2} className="max-lg:col-span-2" onClick={() => open(emptyTeam(region))}>New team</Button>
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[minmax(0,1fr)_20rem] 2xl:grid-cols-[minmax(0,1fr)_26rem]">
        <div className="grid min-w-0 gap-4 max-lg:contents">
          <TeamStage analysis={analysis} selected={selected} onSelect={setSelected} />
          <div className="max-lg:order-2 empty:hidden"><SelectedMember analysis={analysis} selected={selected} onSelect={setSelected} onEdit={() => setEditing(occupant)} /></div>
          <div className="max-lg:order-3"><TeamAnalytics analysis={analysis} /></div>
        </div>
        <div className="max-lg:order-1 lg:sticky lg:top-4 lg:max-h-[calc(100dvh-2rem)] lg:overflow-y-auto"><TeamSummary key={team.id} analysis={analysis} /></div>
      </div>

      <div className="mt-4">
        <Panel title={occupant ? `Replace ${occupant.character} in position ${selected}` : `Choose a card for ${selected === LEADER_POSITION ? "the Leader" : `position ${selected}`}`} actions={<Button icon={Plus} onClick={() => setEditing("new")}>Add member card</Button>}>
          {cards.length === 0 ? (
            <EmptyState icon={UsersRound} title="Your collection is empty" actions={<><ImportButton variant="primary" /><Button icon={Plus} onClick={() => setEditing("new")}>Add member card</Button>{region === "GLOBAL" && <Button onClick={() => update(addExample)}>Load published example</Button>}</>}>
              Import card data and tick the cards you own, then place up to {MAX_TEAM_SIZE} of them on the team.
            </EmptyState>
          ) : (
            <CardBrowser key={region} cards={cards} owned="owned" action={(card) => {
              const reason = whyNotCard(workspace, team, selected, card);
              return <Button className="w-full" disabled={reason !== null} aria-label={reason ? `${card.character}: ${reason}` : `${occupant ? "Replace with" : "Add"} ${card.character}`} onClick={() => place(card)}>{reason ?? (occupant ? "Replace" : "Add to team")}</Button>;
            }} />
          )}
        </Panel>
      </div>
      {editing && <CardForm card={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </>
  );
}
