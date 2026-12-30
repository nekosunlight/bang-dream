// Checks for imported game data that foreign keys cannot express.
import type { SkillKind } from "../engine/effects.ts";
import type { Region } from "./team-validation.ts";

/** A source read for one region must not be recorded against the other region's data. */
export function assertSourceRegion(source: { id: string; region: Region | null }, recordRegion: Region): void {
  if (source.region !== null && source.region !== recordRegion) {
    throw new Error(`DataSource ${source.id} was read for ${source.region} but the record is ${recordRegion}`);
  }
}

export type SkillSlot = "liveSkill" | "gekisoSkill" | "leaderSkill" | "snapshotSkill";

const ALLOWED_KINDS: Record<SkillSlot, readonly SkillKind[]> = {
  liveSkill: ["LIVE"],
  gekisoSkill: ["GEKISO"],
  leaderSkill: ["LEADER"],
  snapshotSkill: ["SNAPSHOT_LIVE", "SNAPSHOT_GEKISO"],
};

/** Skill game ids repeat between kinds, so a link can point at a real but wrong skill. */
export function assertSkillSlot(slot: SkillSlot, skill: { id: string; kind: SkillKind }): void {
  if (!ALLOWED_KINDS[slot].includes(skill.kind)) {
    throw new Error(`${slot} cannot use ${skill.kind} skill ${skill.id}`);
  }
}
