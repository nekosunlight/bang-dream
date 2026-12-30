"use client";

import { ArrowLeft, ArrowRight, Crown, Pencil, Plus, X } from "lucide-react";
import { useState } from "react";
import type { TeamAnalysis } from "../services/team-analysis.ts";
import { LEADER_POSITION } from "../services/team-validation.ts";
import { makeLeader, setCard, setSnapshot, swapPositions } from "../services/workspace.ts";
import { ArtPlaceholder, AttributeMark } from "./game.tsx";
import { MemberPowerTable } from "./power-tables.tsx";
import { skillText } from "./card-browser.tsx";
import { Button, IconButton, number, Panel, Select } from "./ui.tsx";
import { useWorkspace } from "./workspace-provider.tsx";

interface Props { analysis: TeamAnalysis; selected: number; onSelect: (position: number) => void }

export function TeamStage({ analysis, selected, onSelect }: Props) {
  const { updateTeam } = useWorkspace();
  const [dragged, setDragged] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const move = (from: number, to: number) => { updateTeam((team) => swapPositions(team, from, to)); onSelect(to); };

  return (
    <Panel title="Team Composition" tip="The centre member is the Leader. Drag a member onto another position, or use the arrows, to swap them. Artwork is a placeholder.">
      <ol className="grid gap-2 sm:grid-cols-5 sm:items-end sm:gap-3">
        {analysis.cards.map((card, index) => {
          const position = index + 1;
          const leader = position === LEADER_POSITION;
          const power = analysis.power?.members.find((member) => member.position === position)?.total;
          const active = position === selected;
          return (
            <li key={position} draggable={card !== null}
              onDragStart={(event) => { setDragged(position); event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/plain", String(position)); }}
              onDragEnd={() => { setDragged(null); setOver(null); }}
              onDragOver={(event) => { if (dragged !== null && dragged !== position) { event.preventDefault(); setOver(position); } }}
              onDragLeave={() => setOver(null)}
              onDrop={(event) => { event.preventDefault(); if (dragged !== null) move(dragged, position); setDragged(null); setOver(null); }}
              className={`relative min-w-0 overflow-hidden rounded-panel border bg-raised transition-[border-color,box-shadow,opacity] ${leader ? "border-violet shadow-[0_0_22px_-6px_var(--violet)]" : active ? "border-soft" : "border-line"} ${over === position ? "border-dashed border-ink" : ""} ${dragged === position ? "opacity-50" : ""}`}>
              <button type="button" aria-pressed={active} onClick={() => onSelect(position)} className="flex w-full items-stretch gap-3 text-left -outline-offset-2 sm:block">
                {card ? <ArtPlaceholder card={card} className={`min-h-20 w-16 shrink-0 sm:w-full ${leader ? "sm:h-40" : "sm:h-32"}`} />
                  : <span className={`grid min-h-20 w-16 shrink-0 place-items-center text-soft sm:w-full ${leader ? "sm:h-40" : "sm:h-32"}`}><Plus size={24} aria-hidden /></span>}
                <span className="block min-w-0 flex-1 py-2 pr-3 sm:p-3">
                  <span className={`mb-0.5 flex items-center gap-1 text-sm ${leader ? "font-semibold text-violet" : "text-soft"}`}>{leader && <Crown size={14} aria-hidden />}{leader ? "Leader" : `Position ${position}`}</span>
                  <span className="block truncate font-semibold">{card ? card.character : "Empty"}</span>
                  {card ? (
                    <>
                      <span className="flex flex-wrap items-center gap-x-2 text-sm text-soft"><AttributeMark attribute={card.attribute} label={false} /><span>{card.rarity}</span><span>{card.level === null ? "Lv. unknown" : `Lv.${card.level}`}</span></span>
                      <span className="block tabular-nums">{power === undefined ? "Not counted" : number(power)}</span>
                    </>
                  ) : <span className="block text-sm text-soft">Choose a card below</span>}
                </span>
              </button>
              {active && <span aria-hidden className="absolute inset-x-0 bottom-0 h-1 bg-violet" />}
              {card && <IconButton label={`Remove ${card.character}`} icon={X} className="absolute! right-1 top-1 bg-raised/80" onClick={() => updateTeam((team) => setCard(team, position, null))} />}
            </li>
          );
        })}
      </ol>
    </Panel>
  );
}

export function SelectedMember({ analysis, selected, onSelect, onEdit }: Props & { onEdit: () => void }) {
  const { updateTeam, snapshots } = useWorkspace();
  const card = analysis.cards[selected - 1] ?? null;
  if (!card) return null;
  const snapshot = analysis.snapshots[selected - 1] ?? null;
  const usedElsewhere = new Set(analysis.snapshots.flatMap((item, index) => (item && index !== selected - 1 ? [item.id] : [])));
  const options = snapshots.filter((item) => item.id === snapshot?.id || (item.owned && !usedElsewhere.has(item.id)));
  const power = analysis.power?.members.find((member) => member.position === selected);
  const move = (to: number) => { updateTeam((team) => swapPositions(team, selected, to)); onSelect(to); };

  return (
    <Panel title={card.character} actions={
      <div className="flex flex-wrap items-center gap-1">
        <IconButton label="Move left" icon={ArrowLeft} disabled={selected === 1} onClick={() => move(selected - 1)} />
        <IconButton label="Move right" icon={ArrowRight} disabled={selected === 5} onClick={() => move(selected + 1)} />
        {selected !== LEADER_POSITION && <Button icon={Crown} onClick={() => { updateTeam((team) => makeLeader(team, selected)); onSelect(LEADER_POSITION); }}>Make Leader</Button>}
        <Button icon={Pencil} onClick={onEdit}>Edit card</Button>
      </div>
    }>
      <div className="grid gap-6 xl:grid-cols-[minmax(14rem,1fr)_2fr]">
        <div className="space-y-4">
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5">
            {card.name && <><dt className="text-soft">Card</dt><dd>{card.name}</dd></>}
            <dt className="text-soft">Band</dt><dd>{card.band}</dd>
            <dt className="text-soft">Type</dt><dd><AttributeMark attribute={card.attribute} /></dd>
            <dt className="text-soft">Awakening</dt><dd>Stage {card.awakening}</dd>
          </dl>
          <p className="text-soft">{skillText(card)}</p>
          <Select label="Snapshot" value={snapshot?.id ?? ""} blank={options.length > 0 ? "None" : "No Snapshots available"} options={options.map((item) => ({ value: item.id, label: `${item.name} (${item.attribute}, LB${item.limitBreak})` }))} onValue={(id) => updateTeam((team) => setSnapshot(team, selected, id || null))} />
          {card.note && <p className="text-sm text-soft">{card.note}</p>}
        </div>
        {power ? <MemberPowerTable member={power} name={card.character} /> : <p className="text-soft">This member is not counted yet. Check the list of problems in Team Summary.</p>}
      </div>
    </Panel>
  );
}
