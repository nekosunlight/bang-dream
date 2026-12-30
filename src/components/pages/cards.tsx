"use client";

import { Image as ImageIcon, Library, Pencil, Plus } from "lucide-react";
import { useState } from "react";
import { STATS } from "../../engine/team-power.ts";
import { formatPercent, putRecord, type CardRecord, type SnapshotRecord } from "../../services/workspace.ts";
import { CardBrowser } from "../card-browser.tsx";
import { CardForm, SnapshotForm, STAT_NAME } from "../card-form.tsx";
import { AttributeMark } from "../game.tsx";
import { PageHeader } from "../shell.tsx";
import { Button, EmptyState, IconButton, Panel, Segmented, Toggle } from "../ui.tsx";
import { useWorkspace } from "../workspace-provider.tsx";

export function CardCollection() {
  const { region, cards, snapshots, update } = useWorkspace();
  const [tab, setTab] = useState<"cards" | "snapshots">("cards");
  const [card, setCard] = useState<CardRecord | "new" | null>(null);
  const [snapshot, setSnapshot] = useState<SnapshotRecord | "new" | null>(null);

  return (
    <>
      <PageHeader title="Card Collection" subtitle="The member cards and Snapshots your teams are built from.">
        {tab === "cards" ? <Button variant="primary" icon={Plus} onClick={() => setCard("new")}>Add member card</Button> : <Button variant="primary" icon={Plus} onClick={() => setSnapshot("new")}>Add Snapshot</Button>}
      </PageHeader>
      <div className="mb-4"><Segmented label="Collection" value={tab} options={[{ value: "cards", label: `Members (${cards.length})` }, { value: "snapshots", label: `Snapshots (${snapshots.length})` }]} onValue={setTab} /></div>
      <Panel>
        {tab === "cards" && (cards.length === 0 ? (
          <EmptyState icon={Library} title="No member cards yet" actions={<Button icon={Plus} onClick={() => setCard("new")}>Add member card</Button>}>Card data is not downloaded automatically. Enter your own cards, or import a file from Settings.</EmptyState>
        ) : (
          <CardBrowser key={region} cards={cards} action={(item) => (
            <div className="flex flex-wrap items-center justify-between gap-x-2">
              <Toggle label="Owned" checked={item.owned} onChecked={(owned) => update((w) => ({ ...w, cards: putRecord(w.cards, { ...item, owned }) }))} />
              <Button icon={Pencil} aria-label={`Details of ${item.character}`} onClick={() => setCard(item)}>Details</Button>
            </div>
          )} />
        ))}
        {tab === "snapshots" && (snapshots.length === 0 ? (
          <EmptyState icon={ImageIcon} title="No Snapshots yet" actions={<Button icon={Plus} onClick={() => setSnapshot("new")}>Add Snapshot</Button>}>A Snapshot adds a percentage of its member's stats, and more when both share a Type.</EmptyState>
        ) : (
          <ul className="divide-y divide-line">
            {snapshots.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center gap-x-6 gap-y-1 py-3">
                <div className="min-w-0 flex-1 basis-56"><h3 className="truncate font-semibold">{item.name}</h3><p className="text-sm text-soft">Limit Break {item.limitBreak}{!item.owned && ", not owned"}</p></div>
                <span className="w-20"><AttributeMark attribute={item.attribute} /></span>
                <dl className="flex gap-4 text-sm">{STATS.map((stat) => <div key={stat}><dt className="text-soft">{STAT_NAME[stat]}</dt><dd className="tabular-nums">{item.percent[stat] === null ? "Unknown" : `${formatPercent(item.percent[stat])}%`}</dd></div>)}</dl>
                <IconButton label={`Edit ${item.name}`} icon={Pencil} onClick={() => setSnapshot(item)} />
              </li>
            ))}
          </ul>
        ))}
      </Panel>
      {card && <CardForm card={card === "new" ? null : card} onClose={() => setCard(null)} />}
      {snapshot && <SnapshotForm snapshot={snapshot === "new" ? null : snapshot} onClose={() => setSnapshot(null)} />}
    </>
  );
}
