import { Droplet, Flame, Leaf, Sparkles, Sun, type LucideIcon } from "lucide-react";
import type { CardRecord, LeaderSkillEffect, LiveSkill } from "../services/workspace.ts";
import { formatPercent, type Attribute } from "../services/workspace.ts";

export const ATTRIBUTE_STYLE: Record<Attribute, { icon: LucideIcon; color: string }> = {
  Ruby: { icon: Flame, color: "var(--ruby)" },
  Amber: { icon: Sun, color: "var(--amber)" },
  Jade: { icon: Leaf, color: "var(--jade)" },
  Azure: { icon: Droplet, color: "var(--azure)" },
  Violet: { icon: Sparkles, color: "var(--violet-type)" },
};

export function AttributeMark({ attribute, label = true }: { attribute: Attribute; label?: boolean }) {
  const { icon: Icon, color } = ATTRIBUTE_STYLE[attribute];
  return (
    <span className="inline-flex items-center gap-1.5" title={`Type ${attribute}`}>
      <Icon size={16} style={{ color }} aria-hidden /><span className={label ? "" : "sr-only"}>{attribute}</span>
    </span>
  );
}

/** Stands in for card artwork, which this app does not have the rights to include. */
export function ArtPlaceholder({ card, className = "" }: { card: Pick<CardRecord, "character" | "attribute">; className?: string }) {
  const { color } = ATTRIBUTE_STYLE[card.attribute];
  return (
    <div role="img" aria-label={`Placeholder for ${card.character}`} className={`relative grid place-items-center overflow-hidden bg-raised ${className}`}
      style={{ backgroundImage: `linear-gradient(160deg, color-mix(in srgb, ${color} 34%, transparent), transparent 70%)` }}>
      <span aria-hidden className="text-4xl font-semibold text-ink/80">{[...card.character.trim()][0]}</span>
    </div>
  );
}

const STAT_TEXT = { all: "all stats", performance: "Performance", technique: "Technique", visual: "Visual" } as const;

export function describeLeaderEffect({ stats, basisPoints, target }: LeaderSkillEffect): string {
  const who = target.kind === "ALL" ? "everyone" : target.kind === "SKILL_TYPE" ? `${target.value} skill members` : target.kind === "BAND" ? target.value : `${target.value} members`;
  return `+${formatPercent(basisPoints)}% ${STAT_TEXT[stats]} for ${who}`;
}

export const describeLiveSkill = (skill: LiveSkill): string =>
  `+${formatPercent(skill.basisPoints)}% score for ${skill.durationMs / 1000}s${skill.effectType === 2004 ? ", PERFECT or better" : ""}`;
