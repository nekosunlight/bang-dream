"use client";

import { AudioLines, BarChart3 } from "lucide-react";
import { useState } from "react";
import { EFFECT_TYPES } from "../../engine/effects.ts";
import { analyzeTeam, estimateSong } from "../../services/team-analysis.ts";
import { formatTime, type SongRecord } from "../../services/workspace.ts";
import { Bars } from "../charts.tsx";
import { describeLiveSkill } from "../game.tsx";
import { PageHeader } from "../shell.tsx";
import { EmptyState, number, Panel, Segmented, Select } from "../ui.tsx";
import { useWorkspace } from "../workspace-provider.tsx";

export function SkillAnalysis() {
  const { workspace, team, cards, songs } = useWorkspace();
  const [songId, setSongId] = useState(team.songId ?? "");
  const [filter, setFilter] = useState<"all" | "used" | "unused">("all");
  const song = songs.find((item) => item.id === songId) ?? null;
  const analysis = analyzeTeam(workspace, team, song?.id ?? null);
  const estimate = estimateSong(analysis, team.difficulty);
  const skilled = cards.flatMap((card) => (card.liveSkill ? [{ card, skill: card.liveSkill }] : []));
  const teamSkills = analysis.cards.flatMap((card) => (card?.liveSkill ? [card.liveSkill.durationMs] : []));
  const codes = [...EFFECT_TYPES].filter(([, definition]) => filter === "all" || Boolean(definition.resolve) === (filter === "used"));

  return (
    <>
      <PageHeader title="Skill Analysis" subtitle="Compare score skills and see what the calculator understands." />
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 xl:grid-cols-2">
        <Panel title="Skill comparison" tip="Bonus multiplied by duration, in percent-seconds. +100% for 5 seconds is 500. It ignores how many notes fall inside the window.">
          {skilled.length === 0 ? <EmptyState icon={BarChart3} title="No score skills entered">Add a LIVE skill to a member card to compare it here.</EmptyState> : (
            <><p className="-mt-2 mb-4 text-sm text-soft">Bonus % times seconds</p><Bars label="Score skills, percent-seconds" rows={skilled.map(({ card, skill }) => ({ key: card.id, label: card.name ? `${card.character}, ${card.name}` : card.character, value: Math.round((skill.basisPoints * skill.durationMs) / 100_000), detail: describeLiveSkill(skill) })).sort((a, b) => b.value - a.value)} /></>
          )}
        </Panel>

        <Panel title="Score contribution" tip="Estimate for the team open in Team Builder. Points are treated as arriving evenly through the song, so a dense section will be worth more than this in the game.">
          <div className="mb-4"><Select label="Song" value={songId} blank="Choose a song" options={songs.map((item) => ({ value: item.id, label: item.title }))} onValue={setSongId} /></div>
          {typeof estimate === "string" ? <p className="text-soft">{estimate}{song && ` (${team.difficulty})`}</p>
            : song?.lengthMs === null ? <p className="text-soft">Add the song's length to estimate what each skill is worth.</p>
            : estimate.skillGains.length === 0 ? <p className="text-soft">No member of this team has a score skill entered.</p>
            : <Bars label="Estimated points from each skill" rows={estimate.skillGains.map(({ position, points }) => ({ key: String(position), label: analysis.cards[position - 1]!.character, value: points, detail: `About ${((points / estimate.score) * 100).toFixed(1)}% of ${number(estimate.score)}` }))} />}
        </Panel>

        <Panel title="Skill activation windows" className="xl:col-span-2" tip="Each member's skill fires once. Which member gets which window is shuffled at the start of every live, so only the times are fixed.">
          {!song ? <EmptyState icon={AudioLines} title="Choose a song">Select one under Score contribution to see when skills activate.</EmptyState>
            : song.lengthMs === null || song.skillTimesMs.length === 0 ? <EmptyState icon={AudioLines} title="Activation times are not entered">Edit {song.title} in Songs & Charts and add its length and skill activation times.</EmptyState>
            : <Timeline song={song} lengthMs={song.lengthMs} shortest={teamSkills.length > 0 ? Math.min(...teamSkills) : null} longest={teamSkills.length > 0 ? Math.max(...teamSkills) : null} />}
        </Panel>

        <Panel title="Effect types" className="xl:col-span-2" tip="Meanings were read from skill descriptions in the Haneoka API and have not been checked in the game. An unknown code always stops a calculation instead of counting as zero."
          actions={<Segmented label="Show effect types" value={filter} options={[{ value: "all", label: "All" }, { value: "used", label: "Calculated" }, { value: "unused", label: "Not yet" }]} onValue={setFilter} />}>
          <div className="relative overflow-x-auto" tabIndex={0} role="region" aria-label="Effect types">
            <table className="w-full min-w-[34rem] text-left">
              <thead className="text-sm text-soft"><tr><th scope="col" className="py-2 pr-3 font-normal">Code</th><th scope="col" className="px-3 py-2 font-normal">Meaning</th><th scope="col" className="px-3 py-2 font-normal">In calculations</th></tr></thead>
              <tbody>{codes.map(([code, definition]) => (
                <tr key={code} className="border-t border-line"><th scope="row" className="py-2 pr-3 font-normal tabular-nums">{code}</th><td className="px-3 py-2">{definition.meaning}</td><td className={`px-3 py-2 ${definition.resolve ? "text-success" : "text-soft"}`}>{definition.resolve ? "When it has no condition" : "Not yet"}</td></tr>
              ))}</tbody>
            </table>
          </div>
        </Panel>
      </div>
    </>
  );
}

function Timeline({ song, lengthMs, shortest, longest }: { song: SongRecord; lengthMs: number; shortest: number | null; longest: number | null }) {
  const at = (ms: number) => `${Math.min(100, (ms / lengthMs) * 100)}%`;
  return (
    <div>
      <div className="relative h-12 rounded-control bg-raised" role="img" aria-label={`Skill activations at ${song.skillTimesMs.map(formatTime).join(", ")} of ${formatTime(lengthMs)}`}>
        {song.skillTimesMs.map((time, index) => (
          <span key={index} title={`Activation ${index + 1} at ${formatTime(time)}`} className="absolute inset-y-0 border-l-2" style={{ left: at(time), width: longest === null ? 0 : at(Math.min(longest, lengthMs - time)), borderColor: "var(--chart-1)", background: "color-mix(in srgb, var(--chart-1) 30%, transparent)" }} />
        ))}
      </div>
      <div className="mt-1 flex justify-between text-sm tabular-nums text-soft"><span>0:00</span><span>{formatTime(lengthMs)}</span></div>
      <ol className="mt-3 flex flex-wrap gap-x-6 gap-y-1">{song.skillTimesMs.map((time, index) => <li key={index}><span className="text-soft">{index + 1}</span> <span className="tabular-nums">{formatTime(time)}</span></li>)}</ol>
      <p className="mt-3 text-sm text-soft">{longest === null || shortest === null ? "No score skill is entered for this team, so only the start of each window is shown." : shortest === longest ? `Shaded for ${longest / 1000} seconds, this team's skill duration.` : `Shaded for this team's longest skill, ${longest / 1000} seconds. The shortest is ${shortest / 1000}.`}</p>
    </div>
  );
}
