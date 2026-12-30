"use client";

import { Plus, Save, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import type { Stat } from "../engine/effects.ts";
import { STATS } from "../engine/team-power.ts";
import {
  ATTRIBUTES, BANDS, formatPercent, LEVEL_CAP, newId, parseInteger, parseList, parsePercent, putRecord, RARITIES, removeCard, removeSnapshot, teamsUsing,
  type Attribute, type CardRecord, type LeaderSkillEffect, type Rarity, type SnapshotRecord, type StatValues,
} from "../services/workspace.ts";
import { CardProgressForm, SnapshotProgressForm } from "./progress-form.tsx";
import { STAT_NAME } from "./stat-names.ts";
import { Button, Dialog, focusFirstError, Select, StagePicker, TextField, Toggle } from "./ui.tsx";
import { useWorkspace } from "./workspace-provider.tsx";

type StatText = Record<Stat, string>;
type Errors = Record<string, string>;

const statText = (values: StatValues | undefined, format: (value: number) => string): StatText => {
  const read = (stat: Stat) => (values?.[stat] == null ? "" : format(values[stat]));
  return { performance: read("performance"), technique: read("technique"), visual: read("visual") };
};

/** Blank stays null (not entered). Text that is not a number becomes an error. */
function readOptional(text: string, parse: (text: string) => number | null, key: string, message: string, errors: Errors): number | null {
  if (!text.trim()) return null;
  const value = parse(text);
  if (value === null) errors[key] = message;
  return value;
}

function StatInputs({ legend, hint, value, errors, onValue }: { legend: string; hint: string; value: StatText; errors: Errors; onValue: (value: StatText) => void }) {
  return (
    <fieldset>
      <legend className="mb-2 font-semibold">{legend}</legend>
      <div className="grid grid-cols-3 gap-2">
        {STATS.map((stat) => <TextField key={stat} label={STAT_NAME[stat]} inputMode="decimal" value={value[stat]} error={errors[stat]} onText={(text) => onValue({ ...value, [stat]: text })} />)}
      </div>
      <p className="mt-1 text-sm text-soft">{hint}</p>
    </fieldset>
  );
}

const TARGETS = [
  { value: "ALL:", label: "Everyone" },
  ...BANDS.map((band) => ({ value: `BAND:${band}`, label: band })),
  ...ATTRIBUTES.map((attribute) => ({ value: `ATTRIBUTE:${attribute}`, label: `Type ${attribute}` })),
  { value: "SKILL_TYPE:", label: "A skill type" },
];

interface EffectText { stats: Stat | "all"; percent: string; target: string; skillType: string }

const toEffectText = ({ stats, basisPoints, target }: LeaderSkillEffect): EffectText => ({
  stats, percent: formatPercent(basisPoints),
  target: target.kind === "ALL" || target.kind === "SKILL_TYPE" ? `${target.kind}:` : `${target.kind}:${target.value}`,
  skillType: target.kind === "SKILL_TYPE" ? target.value : "",
});

function readEffect(effect: EffectText, index: number, errors: Errors): LeaderSkillEffect | null {
  const basisPoints = parsePercent(effect.percent);
  if (basisPoints === null) errors[`effect${index}`] = "Enter a percentage";
  const at = effect.target.indexOf(":");
  const kind = effect.target.slice(0, at) as LeaderSkillEffect["target"]["kind"];
  const value = kind === "SKILL_TYPE" ? effect.skillType.trim() : effect.target.slice(at + 1);
  if (kind === "SKILL_TYPE" && !value) errors[`type${index}`] = "Name the skill type";
  if (basisPoints === null) return null;
  return { stats: effect.stats, basisPoints, target: kind === "ALL" ? { kind } : { kind, value } };
}

function FormActions({ onDelete }: { onDelete: (() => void) | null }) {
  return (
    <div className="flex flex-wrap justify-between gap-2 border-t border-line pt-4">
      {onDelete ? <Button variant="danger" icon={Trash2} onClick={onDelete}>Delete</Button> : <span />}
      <Button type="submit" variant="primary" icon={Save}>Save card</Button>
    </div>
  );
}

const deleteQuestion = (name: string, teams: number) =>
  teams > 0 ? `Delete ${name}? It will also be removed from ${teams} ${teams === 1 ? "team" : "teams"}.` : `Delete ${name}?`;

export function CardForm({ card, onClose }: { card: CardRecord | null; onClose: () => void }) {
  return card?.catalog ? <CardProgressForm card={card} catalog={card.catalog} onClose={onClose} /> : <ManualCardForm card={card} onClose={onClose} />;
}

function ManualCardForm({ card, onClose }: { card: CardRecord | null; onClose: () => void }) {
  const { workspace, region, update, notify } = useWorkspace();
  const [form, setForm] = useState(() => ({
    character: card?.character ?? "", name: card?.name ?? "", band: card?.band ?? "", attribute: card?.attribute ?? "", rarity: card?.rarity ?? "",
    owned: card?.owned ?? true, level: card?.level == null ? "" : String(card.level), awakening: card?.awakening ?? 1, base: statText(card?.base, String),
    tags: card?.tags.join(", ") ?? "", skillTypes: card?.skillTypes.join(", ") ?? "", note: card?.note ?? "",
    skill: card?.liveSkill ? String(card.liveSkill.effectType) : "", skillPercent: card?.liveSkill ? formatPercent(card.liveSkill.basisPoints) : "", skillSeconds: card?.liveSkill ? String(card.liveSkill.durationMs / 1000) : "",
    effects: card?.leaderSkill.map(toEffectText) ?? [],
  }));
  const [errors, setErrors] = useState<Errors>({});
  const set = (change: Partial<typeof form>) => setForm((current) => ({ ...current, ...change }));
  const setEffect = (index: number, change: Partial<EffectText>) => set({ effects: form.effects.map((effect, i) => (i === index ? { ...effect, ...change } : effect)) });

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const found: Errors = {};
    if (!form.character.trim()) found.character = "Enter a character name";
    if (!form.band) found.band = "Choose a band";
    if (!form.attribute) found.attribute = "Choose a Type";
    if (!form.rarity) found.rarity = "Choose a rarity";
    const level = readOptional(form.level, parseInteger, "level", "Enter a whole number", found);
    if (level !== null && form.rarity) {
      const cap = LEVEL_CAP[form.rarity as Rarity];
      if (level < 1 || level > cap) found.level = `${form.rarity} cards go from 1 to ${cap}`;
    }
    const stat = (key: Stat) => readOptional(form.base[key], parseInteger, key, "Whole number only", found);
    const base = { performance: stat("performance"), technique: stat("technique"), visual: stat("visual") };
    const basisPoints = form.skill ? parsePercent(form.skillPercent) : null;
    const seconds = /^\d{1,3}(\.\d{1,3})?$/.test(form.skillSeconds.trim()) ? Math.round(Number(form.skillSeconds) * 1000) : 0;
    if (form.skill && basisPoints === null) found.skillPercent = "Enter a percentage";
    if (form.skill && seconds < 1) found.skillSeconds = "Enter seconds, such as 5";
    const leaderSkill = form.effects.map((effect, index) => readEffect(effect, index, found));
    setErrors(found);
    if (Object.keys(found).length > 0) return focusFirstError(event.currentTarget);
    const record: CardRecord = {
      id: card?.id ?? newId(), region: card?.region ?? region, character: form.character.trim(), name: form.name.trim(), band: form.band,
      attribute: form.attribute as Attribute, rarity: form.rarity as Rarity, owned: form.owned, level, training: card?.training ?? 1, awakening: form.awakening, liveSkillLevel: card?.liveSkillLevel ?? 1, catalog: null, base,
      tags: parseList(form.tags), skillTypes: parseList(form.skillTypes), note: form.note.trim(),
      liveSkill: form.skill ? { effectType: form.skill === "2004" ? 2004 : 2000, basisPoints: basisPoints!, durationMs: seconds } : null,
      leaderSkill: leaderSkill.filter((effect) => effect !== null),
    };
    update((w) => ({ ...w, cards: putRecord(w.cards, record) }));
    notify(`${record.character} saved`);
    onClose();
  };
  const remove = card && (() => {
    if (!window.confirm(deleteQuestion(card.character, teamsUsing(workspace, card.id)))) return;
    update((w) => removeCard(w, card.id));
    onClose();
  });

  return (
    <Dialog title={card ? `Edit ${card.character}` : "Add member card"} onClose={onClose}>
      <form noValidate onSubmit={submit} className="space-y-6">
        {Object.keys(errors).length > 0 && <p role="alert" className="text-danger">Some fields need fixing before this card can be saved.</p>}
        <div className="grid gap-3 sm:grid-cols-2">
          <TextField label="Character" value={form.character} error={errors.character} onText={(character) => set({ character })} />
          <TextField label="Card name (optional)" value={form.name} onText={(name) => set({ name })} />
          <Select label="Band" value={form.band} options={BANDS} blank="Choose a band" error={errors.band} onValue={(band) => set({ band })} />
          <div className="grid grid-cols-2 gap-3">
            <Select label="Type" value={form.attribute} options={ATTRIBUTES} blank="Choose" error={errors.attribute} onValue={(attribute) => set({ attribute })} />
            <Select label="Rarity" value={form.rarity} options={RARITIES} blank="Choose" error={errors.rarity} onValue={(rarity) => set({ rarity })} />
          </div>
          <TextField label="Level" inputMode="numeric" value={form.level} error={errors.level} onText={(level) => set({ level })} />
          <StagePicker label="Awakening" value={form.awakening} hint={`${form.awakening * 5}% for a matching song Type, ${form.awakening * 5}% for a matching tag`} onValue={(awakening) => set({ awakening })} />
        </div>
        <Toggle label="I own this card" checked={form.owned} onChecked={(owned) => set({ owned })} />
        <StatInputs legend="Base stats" hint="Level, Training, Awakening and Character Rank included; no team or song bonuses. Leave blank if you do not know a value." value={form.base} errors={errors} onValue={(base) => set({ base })} />

        <fieldset>
          <legend className="mb-2 font-semibold">LIVE skill</legend>
          <div className="grid gap-3 sm:grid-cols-[2fr_1fr_1fr]">
            <Select label="Effect" value={form.skill} blank="Not entered, or not a score skill" options={[{ value: "2000", label: "Score up" }, { value: "2004", label: "Score up on PERFECT or better" }]} onValue={(skill) => set({ skill })} />
            {form.skill && <TextField label="Bonus (%)" inputMode="decimal" value={form.skillPercent} error={errors.skillPercent} onText={(skillPercent) => set({ skillPercent })} />}
            {form.skill && <TextField label="Seconds" inputMode="decimal" value={form.skillSeconds} error={errors.skillSeconds} onText={(skillSeconds) => set({ skillSeconds })} />}
          </div>
        </fieldset>

        <fieldset className="space-y-3">
          <legend className="mb-2 font-semibold">Leader Skill</legend>
          <p className="text-sm text-soft">Counts only when this card is the Leader. Add one line per effect.</p>
          {form.effects.map((effect, index) => (
            <div key={index} className="grid grid-cols-2 items-start gap-2 border-t border-line pt-3 sm:grid-cols-[6rem_1fr_1.3fr_auto]">
              <TextField label="Bonus (%)" inputMode="decimal" value={effect.percent} error={errors[`effect${index}`]} onText={(percent) => setEffect(index, { percent })} />
              <Select label="Stat" value={effect.stats} options={[{ value: "all", label: "All stats" }, ...STATS.map((stat) => ({ value: stat, label: STAT_NAME[stat] }))]} onValue={(stats) => setEffect(index, { stats: stats as Stat | "all" })} />
              <div className="space-y-2">
                <Select label="Who gets it" value={effect.target} options={TARGETS} onValue={(target) => setEffect(index, { target })} />
                {effect.target === "SKILL_TYPE:" && <TextField label="Skill type" placeholder="COMBO" value={effect.skillType} error={errors[`type${index}`]} onText={(skillType) => setEffect(index, { skillType })} />}
              </div>
              <Button variant="ghost" className="mt-6" aria-label={`Remove effect ${index + 1}`} onClick={() => set({ effects: form.effects.filter((_, i) => i !== index) })}>Remove</Button>
            </div>
          ))}
          <Button icon={Plus} onClick={() => set({ effects: [...form.effects, { stats: "all", percent: "", target: "ALL:", skillType: "" }] })}>Add effect</Button>
        </fieldset>

        <div className="grid gap-3 sm:grid-cols-2">
          <TextField label="Specialty tags" hint="Separate with commas. Matched against song tags." value={form.tags} onText={(tags) => set({ tags })} />
          <TextField label="Skill types" hint="Such as COMBO, LIFE. Some Leader Skills target these." value={form.skillTypes} onText={(skillTypes) => set({ skillTypes })} />
        </div>
        <TextField label="Note or source (optional)" value={form.note} onText={(note) => set({ note })} />
        <FormActions onDelete={remove} />
      </form>
    </Dialog>
  );
}

export function SnapshotForm({ snapshot, onClose }: { snapshot: SnapshotRecord | null; onClose: () => void }) {
  return snapshot?.catalog ? <SnapshotProgressForm snapshot={snapshot} catalog={snapshot.catalog} onClose={onClose} /> : <ManualSnapshotForm snapshot={snapshot} onClose={onClose} />;
}

function ManualSnapshotForm({ snapshot, onClose }: { snapshot: SnapshotRecord | null; onClose: () => void }) {
  const { workspace, region, update, notify } = useWorkspace();
  const [form, setForm] = useState(() => ({
    name: snapshot?.name ?? "", attribute: snapshot?.attribute ?? "", owned: snapshot?.owned ?? true, limitBreak: snapshot?.limitBreak ?? 1,
    percent: statText(snapshot?.percent, formatPercent), note: snapshot?.note ?? "",
  }));
  const [errors, setErrors] = useState<Errors>({});
  const set = (change: Partial<typeof form>) => setForm((current) => ({ ...current, ...change }));

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const found: Errors = {};
    if (!form.name.trim()) found.name = "Enter a name";
    if (!form.attribute) found.attribute = "Choose a Type";
    const stat = (key: Stat) => readOptional(form.percent[key], parsePercent, key, "Such as 28.93", found);
    const percent = { performance: stat("performance"), technique: stat("technique"), visual: stat("visual") };
    setErrors(found);
    if (Object.keys(found).length > 0) return focusFirstError(event.currentTarget);
    const record: SnapshotRecord = {
      id: snapshot?.id ?? newId(), region: snapshot?.region ?? region, name: form.name.trim(), attribute: form.attribute as Attribute,
      owned: form.owned, level: snapshot?.level ?? null, limitBreak: form.limitBreak, catalog: null, percent, note: form.note.trim(),
    };
    update((w) => ({ ...w, snapshots: putRecord(w.snapshots, record) }));
    notify(`${record.name} saved`);
    onClose();
  };
  const remove = snapshot && (() => {
    if (!window.confirm(deleteQuestion(snapshot.name, teamsUsing(workspace, snapshot.id)))) return;
    update((w) => removeSnapshot(w, snapshot.id));
    onClose();
  });

  return (
    <Dialog title={snapshot ? `Edit ${snapshot.name}` : "Add Snapshot"} onClose={onClose}>
      <form noValidate onSubmit={submit} className="space-y-6">
        <div className="grid gap-3 sm:grid-cols-2">
          <TextField label="Name" value={form.name} error={errors.name} onText={(name) => set({ name })} />
          <Select label="Type" value={form.attribute} options={ATTRIBUTES} blank="Choose a Type" error={errors.attribute} onValue={(attribute) => set({ attribute })} />
        </div>
        <StagePicker label="Limit Break" value={form.limitBreak} hint={`Type Link gives ${form.limitBreak * 5}% when the member has the same Type`} onValue={(limitBreak) => set({ limitBreak })} />
        <StatInputs legend="Stat bonus (%)" hint="As shown at the Snapshot's current level. Leave blank if you do not know a value." value={form.percent} errors={errors} onValue={(percent) => set({ percent })} />
        <Toggle label="I own this Snapshot" checked={form.owned} onChecked={(owned) => set({ owned })} />
        <TextField label="Note or source (optional)" value={form.note} onText={(note) => set({ note })} />
        <FormActions onDelete={remove} />
      </form>
    </Dialog>
  );
}
