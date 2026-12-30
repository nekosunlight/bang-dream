"use client";

import { ExternalLink, Save } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import { STATS } from "../engine/team-power.ts";
import { deriveAll, deriveCard, deriveSnapshot, levelCap } from "../services/catalog.ts";
import { formatPercent, parseInteger, putRecord, type CardCatalog, type CardRecord, type SnapshotCatalog, type SnapshotRecord, type Workspace } from "../services/workspace.ts";
import { AttributeMark, describeLeaderEffect, describeLiveSkill } from "./game.tsx";
import { STAT_NAME } from "./stat-names.ts";
import { Button, Dialog, focusFirstError, number, StagePicker, TextField, Toggle } from "./ui.tsx";
import { useWorkspace } from "./workspace-provider.tsx";

const levelError = (level: number | null, cap: number) => (level === null || level < 1 || level > cap ? `Whole number from 1 to ${cap}` : undefined);

function Stats({ title, value }: { title: string; value: (stat: (typeof STATS)[number]) => string }) {
  return (
    <section aria-live="polite">
      <h3 className="mb-2 font-semibold">{title}</h3>
      <dl className="grid grid-cols-3 gap-2">{STATS.map((stat) => <div key={stat}><dt className="text-sm text-soft">{STAT_NAME[stat]}</dt><dd className="text-xl font-semibold tabular-nums">{value(stat)}</dd></div>)}</dl>
    </section>
  );
}

function Actions({ children, onMax }: { children: ReactNode; onMax: () => void }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
      <Button onClick={onMax}>Set everything to maximum</Button>
      <div className="flex flex-wrap items-center gap-3">{children}<Button type="submit" variant="primary" icon={Save}>Save</Button></div>
    </div>
  );
}

/** For imported cards: the player enters progress and the stats follow. */
export function CardProgressForm({ card, catalog, onClose }: { card: CardRecord; catalog: CardCatalog; onClose: () => void }) {
  const { workspace, region, update, notify } = useWorkspace();
  const [draft, setDraft] = useState(card);
  const [levelText, setLevelText] = useState(String(card.level ?? ""));
  const [rankText, setRankText] = useState(String(workspace.characterRanks[region][card.character] ?? ""));
  const [checked, setChecked] = useState(false);
  const cap = levelCap(card.rarity, draft.training);
  const level = parseInteger(levelText);
  const rank = rankText.trim() ? parseInteger(rankText) : 1;
  const levelProblem = levelError(level, cap);
  const rankProblem = !rank ? "Whole number from 1" : undefined;
  const withRank = (w: Workspace): Workspace => (rankText.trim() && rank ? { ...w, characterRanks: { ...w.characterRanks, [region]: { ...w.characterRanks[region], [card.character]: rank } } } : w);
  const preview = deriveCard(withRank(workspace), { ...draft, level: levelProblem ? null : level });
  const set = (change: Partial<CardRecord>) => setDraft((current) => ({ ...current, ...change }));

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setChecked(true);
    if (levelProblem || rankProblem) return focusFirstError(event.currentTarget);
    update((w) => deriveAll({ ...withRank(w), cards: putRecord(w.cards, preview) }));
    notify(`${card.character} saved`);
    onClose();
  };

  return (
    <Dialog title={card.character} onClose={onClose}>
      <form noValidate onSubmit={submit} className="space-y-6">
        <div>
          <p className="font-semibold">{card.name}</p>
          <p className="mt-1 flex flex-wrap gap-x-3 text-soft"><span>{card.band}</span><AttributeMark attribute={card.attribute} /><span>{card.rarity}</span></p>
          {card.note && <p className="mt-1 text-sm text-soft">{card.note}</p>}
        </div>
        <Toggle label="I own this card" checked={draft.owned} onChecked={(owned) => set({ owned })} />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Level" hint={`Up to ${cap} at Training ${draft.training}`} inputMode="numeric" value={levelText} error={checked || levelText ? levelProblem : undefined} onText={setLevelText} />
          <TextField label={`Character Rank of ${card.character}`} hint="Shared by all of her cards. Blank counts as rank 1." inputMode="numeric" value={rankText} error={rankProblem} onText={setRankText} />
          <StagePicker label="Training" value={draft.training} hint={`+${(draft.training - 1) * 2.5}% stats`} onValue={(training) => set({ training })} />
          <StagePicker label="Awakening" value={draft.awakening} hint={`+${(draft.awakening - 1) * 2.5}% stats, Leader Skill Lv.${draft.awakening}`} onValue={(awakening) => set({ awakening })} />
          <StagePicker label="LIVE skill level" value={draft.liveSkillLevel} hint={preview.liveSkill ? describeLiveSkill(preview.liveSkill) : "This skill is not calculated yet"} onValue={(liveSkillLevel) => set({ liveSkillLevel })} />
        </div>
        <Stats title="Base stats at this progress" value={(stat) => (preview.base[stat] === null ? "–" : number(preview.base[stat]))} />
        <dl className="space-y-3">
          <div><dt className="text-sm text-soft">LIVE skill</dt><dd>{catalog.liveName}</dd></div>
          <div><dt className="text-sm text-soft">Leader Skill</dt><dd>{catalog.leaderName}{preview.leaderSkill.map((effect, index) => <span key={index} className="block text-soft">{describeLeaderEffect(effect)}</span>)}{catalog.leaderUnsupported.map((text) => <span key={text} className="block text-warning">Left out: {text}</span>)}</dd></div>
        </dl>
        <Actions onMax={() => { const training = 5; set({ training, awakening: 5, liveSkillLevel: 5 }); setLevelText(String(levelCap(card.rarity, training))); }}>
          {card.region === "GLOBAL" && <a className="inline-flex items-center gap-1.5 text-violet underline" href={`https://haneoka.com/intl/en/cards/${catalog.gameId}/`} target="_blank" rel="noreferrer">See artwork on Haneoka<ExternalLink size={14} aria-hidden /></a>}
        </Actions>
      </form>
    </Dialog>
  );
}

export function SnapshotProgressForm({ snapshot, catalog, onClose }: { snapshot: SnapshotRecord; catalog: SnapshotCatalog; onClose: () => void }) {
  const { workspace, update, notify } = useWorkspace();
  const [draft, setDraft] = useState(snapshot);
  const [levelText, setLevelText] = useState(String(snapshot.level ?? ""));
  const cap = workspace.levelRates[snapshot.region].snapshot[catalog.levelGroup]?.length ?? 1;
  const level = parseInteger(levelText);
  const problem = levelError(level, cap);
  const preview = deriveSnapshot(workspace, { ...draft, level: problem ? null : level });

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (problem) return focusFirstError(event.currentTarget);
    update((w) => ({ ...w, snapshots: putRecord(w.snapshots, preview) }));
    notify(`${snapshot.name} saved`);
    onClose();
  };
  return (
    <Dialog title={snapshot.name} onClose={onClose}>
      <form noValidate onSubmit={submit} className="space-y-6">
        <div><AttributeMark attribute={snapshot.attribute} />{snapshot.note && <p className="mt-1 text-sm text-soft">{snapshot.note}</p>}</div>
        <Toggle label="I own this Snapshot" checked={draft.owned} onChecked={(owned) => setDraft({ ...draft, owned })} />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Level" hint={`Up to ${cap} at full Limit Break`} inputMode="numeric" value={levelText} error={problem} onText={setLevelText} />
          <StagePicker label="Limit Break" value={draft.limitBreak} hint={`Type Link gives ${draft.limitBreak * 5}% when the member has the same Type`} onValue={(limitBreak) => setDraft({ ...draft, limitBreak })} />
        </div>
        <Stats title="Stat bonus at this level" value={(stat) => (preview.percent[stat] === null ? "–" : `${formatPercent(preview.percent[stat])}%`)} />
        <Actions onMax={() => { setDraft({ ...draft, limitBreak: 5 }); setLevelText(String(cap)); }}>{null}</Actions>
      </form>
    </Dialog>
  );
}
