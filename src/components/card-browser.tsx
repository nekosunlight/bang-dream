"use client";

import { LayoutGrid, List, Search, SearchX } from "lucide-react";
import { useState, type ReactNode } from "react";
import { ATTRIBUTES, BANDS, basePower, RARITIES, type CardRecord } from "../services/workspace.ts";
import { ArtPlaceholder, AttributeMark, describeLeaderEffect, describeLiveSkill } from "./game.tsx";
import { EmptyState, number, Segmented, Select, TextField } from "./ui.tsx";

type Sort = "power" | "rarity" | "name";
const SORTS = [{ value: "power", label: "Base power" }, { value: "rarity", label: "Rarity" }, { value: "name", label: "Name" }];

export function skillText(card: CardRecord): string {
  const live = card.liveSkill ? describeLiveSkill(card.liveSkill) : card.catalog && `${card.catalog.liveName} (not calculated)`;
  const parts = [live && `LIVE: ${live}`, ...card.leaderSkill.map((effect) => `Leader: ${describeLeaderEffect(effect)}`)].filter(Boolean);
  return parts.length > 0 ? parts.join(". ") : "No skill entered";
}

function compare(sort: Sort) {
  const byName = (a: CardRecord, b: CardRecord) => a.character.localeCompare(b.character) || a.name.localeCompare(b.name);
  if (sort === "name") return byName;
  if (sort === "rarity") return (a: CardRecord, b: CardRecord) => RARITIES.indexOf(b.rarity) - RARITIES.indexOf(a.rarity) || byName(a, b);
  return (a: CardRecord, b: CardRecord) => (basePower(b) ?? -1) - (basePower(a) ?? -1) || byName(a, b); // unknown last
}

interface Props {
  cards: CardRecord[];
  /** Start on owned cards only. */
  owned?: "all" | "owned" | "missing";
  action: (card: CardRecord) => ReactNode;
}

export function CardBrowser({ cards, owned: initialOwned = "all", action }: Props) {
  const [query, setQuery] = useState("");
  const [band, setBand] = useState("");
  const [attribute, setAttribute] = useState("");
  const [owned, setOwned] = useState(initialOwned);
  const [sort, setSort] = useState<Sort>("power");
  const [view, setView] = useState<"grid" | "list">("grid");
  const words = query.trim().toLowerCase();
  const shown = cards
    .filter((card) => (!words || `${card.character} ${card.name}`.toLowerCase().includes(words)) && (!band || card.band === band) && (!attribute || card.attribute === attribute) && (owned === "all" || card.owned === (owned === "owned")))
    .sort(compare(sort));

  return (
    <div>
      <div className="mb-4 grid grid-cols-2 items-end gap-2 md:grid-cols-3 xl:grid-cols-[minmax(10rem,2fr)_repeat(4,minmax(7rem,1fr))_auto]">
        <div className="col-span-2 md:col-span-1"><TextField label="Search" type="search" placeholder="Character or card name" value={query} onText={setQuery} /></div>
        <Select label="Band" value={band} options={BANDS} blank="All bands" onValue={setBand} />
        <Select label="Type" value={attribute} options={ATTRIBUTES} blank="All Types" onValue={setAttribute} />
        <Select label="Ownership" value={owned} options={[{ value: "all", label: "All cards" }, { value: "owned", label: "Owned" }, { value: "missing", label: "Not owned" }]} onValue={(value) => setOwned(value as typeof owned)} />
        <Select label="Sort by" value={sort} options={SORTS} onValue={(value) => setSort(value as Sort)} />
        <Segmented label="View" value={view} options={[{ value: "grid", label: "Grid view", icon: LayoutGrid }, { value: "list", label: "List view", icon: List }]} onValue={setView} />
      </div>
      <p role="status" className="mb-3 flex items-center gap-1.5 text-sm text-soft"><Search size={14} aria-hidden />{shown.length} of {cards.length} cards</p>
      {shown.length === 0 && <EmptyState icon={SearchX} title="No cards match">Change the search or filters to see more.</EmptyState>}
      {view === "grid" ? (
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-[repeat(auto-fill,minmax(13.5rem,1fr))] sm:gap-3">
          {shown.map((card) => (
            <li key={card.id} className={`flex flex-col overflow-hidden rounded-panel border border-line bg-raised ${card.owned ? "" : "border-dashed"}`}>
              <ArtPlaceholder card={card} className={`h-24 ${card.owned ? "" : "opacity-60"}`} />
              <div className="flex flex-1 flex-col gap-1.5 p-3">
                <div className="flex items-baseline justify-between gap-2"><h3 className="truncate font-semibold">{card.character}</h3><span className="text-sm text-soft">{card.rarity}</span></div>
                <p className="truncate text-sm text-soft">{card.name || card.band}</p>
                <div className="flex flex-wrap items-center justify-between gap-x-2 text-sm"><AttributeMark attribute={card.attribute} /><span className="tabular-nums">{powerText(card)}</span></div>
                {card.name && <p className="truncate text-sm text-soft">{card.band}</p>}
                <p className="line-clamp-2 text-sm text-soft" title={skillText(card)}>{skillText(card)}</p>
                <div className="mt-auto pt-2">{action(card)}</div>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <ul className="divide-y divide-line border-y border-line">
          {shown.map((card) => (
            <li key={card.id} className="grid grid-cols-[3rem_1fr_auto] items-center gap-x-3 gap-y-1 py-2 md:grid-cols-[3rem_1.2fr_9rem_6rem_6rem_2fr_auto]">
              <ArtPlaceholder card={card} className="size-12 rounded-control [&>span]:text-lg" />
              <div className="min-w-0"><h3 className="truncate font-semibold">{card.character}</h3><p className="truncate text-sm text-soft">{card.rarity}{card.name && `, ${card.name}`}{!card.owned && ", not owned"}</p></div>
              <span className="truncate text-sm text-soft max-md:hidden">{card.band}</span>
              <span className="text-sm max-md:hidden"><AttributeMark attribute={card.attribute} /></span>
              <span className="text-right tabular-nums max-md:hidden">{powerText(card)}</span>
              <span className="truncate text-sm text-soft max-md:hidden" title={skillText(card)}>{skillText(card)}</span>
              {action(card)}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const powerText = (card: CardRecord) => { const power = basePower(card); return power === null ? "Power unknown" : number(power); };
