"use client";

import { CircleAlert, CircleCheck, Info } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { STATS } from "../engine/team-power.ts";
import { analyzeTeam, estimateSong, type TeamAnalysis } from "../services/team-analysis.ts";
import { ATTRIBUTES, parseInteger } from "../services/workspace.ts";
import { STAT_NAME } from "./stat-names.ts";
import { Bars, TargetMeter, Trend } from "./charts.tsx";
import { ATTRIBUTE_STYLE } from "./game.tsx";
import { SOURCES, sourceTotal } from "./power-tables.tsx";
import { number, Panel, Segmented, TextField } from "./ui.tsx";
import { useWorkspace } from "./workspace-provider.tsx";

const ESTIMATE_NOTE = "An estimate, not a game score: every note PERFECT, full combo, no GEKISO ranking bonus. Notes are assumed to be spread evenly because no chart file is loaded.";

export function TeamSummary({ analysis }: { analysis: TeamAnalysis }) {
  const { team, updateTeam } = useWorkspace();
  const [target, setTarget] = useState(team.targetPower === null ? "" : number(team.targetPower));
  const { power, cards, problems, gaps, complete } = analysis;
  const counted = power?.members.length ?? 0;
  const estimate = estimateSong(analysis, team.difficulty);
  const targetValue = parseInteger(target);
  const targetError = target.trim() && !targetValue ? "Enter a whole number above 0" : undefined;
  const members = cards.filter((card) => card !== null);
  const bands = [...new Set(members.map((card) => card.band))];

  return (
    <Panel title="Team Summary">
      <div aria-live="polite">
        <p className="text-soft">{complete ? "Total Power" : `Total Power, ${counted} of 5 members counted`}</p>
        <p className="text-5xl font-bold tabular-nums tracking-tight">{power ? number(power.total) : "Unavailable"}</p>
      </div>

      <div className="mt-5 border-t border-line pt-4">
        <h3 className="text-soft">Estimated Score, without skills</h3>
        {typeof estimate === "string" ? <p>{estimate}</p> : (
          <>
            <p className="text-2xl font-semibold tabular-nums">{number(estimate.score)}</p>
            {estimate.skillGains.length > 0 && <p className="text-sm text-soft">Score skills could add about {number(estimate.skillGains.reduce((sum, gain) => sum + gain.points, 0))}, counting {estimate.skillGains.length} of 5 members</p>}
            <p className="mt-1 text-sm text-soft">{ESTIMATE_NOTE}</p>
          </>
        )}
      </div>

      <div className="mt-5 space-y-3 border-t border-line pt-4">
        <TextField label="Target power" inputMode="numeric" placeholder="Not set" value={target} error={targetError} onText={(text) => { setTarget(text); updateTeam((current) => ({ ...current, targetPower: parseInteger(text) || null })); }} />
        {power && team.targetPower !== null && <TargetMeter value={power.total} target={team.targetPower} />}
      </div>

      {members.length > 0 && (
        <div className="mt-5 grid gap-6 border-t border-line pt-4 sm:grid-cols-2 lg:grid-cols-1 2xl:grid-cols-2">
          <div><h3 className="mb-3 text-soft">Types</h3><Bars label="Members by Type" max={5} rows={ATTRIBUTES.filter((attribute) => members.some((card) => card.attribute === attribute)).map((attribute) => ({ key: attribute, label: attribute, value: members.filter((card) => card.attribute === attribute).length, color: ATTRIBUTE_STYLE[attribute].color }))} /></div>
          <div><h3 className="mb-3 text-soft">Bands</h3><Bars label="Members by band" max={5} rows={bands.map((band) => ({ key: band, label: band, value: members.filter((card) => card.band === band).length }))} /></div>
        </div>
      )}

      {(problems.length > 0 || gaps.length > 0) && (
        <div className="mt-5 space-y-4 border-t border-line pt-4">
          {problems.length > 0 && <div><h3 className="flex items-center gap-1.5 font-semibold text-danger"><CircleAlert size={16} aria-hidden />Needs fixing</h3><ul className="mt-1 list-disc space-y-1 pl-5">{problems.map((text) => <li key={text}>{text}</li>)}</ul></div>}
          {gaps.length > 0 && <div><h3 className="flex items-center gap-1.5 font-semibold text-warning"><Info size={16} aria-hidden />Counted as nothing</h3><ul className="mt-1 list-disc space-y-1 pl-5">{gaps.map((text) => <li key={text}>{text}{(text.startsWith("Band Items") || text.startsWith("Total Character")) && <> (<Link href="/settings#band-items" className="text-violet underline">set in Settings</Link>)</>}</li>)}</ul></div>}
        </div>
      )}
      {complete && gaps.length === 0 && <p className="mt-5 flex items-center gap-1.5 border-t border-line pt-4 text-success"><CircleCheck size={16} aria-hidden />Every value this total needs is filled in</p>}
    </Panel>
  );
}

export function TeamAnalytics({ analysis }: { analysis: TeamAnalysis }) {
  const { workspace, team, songs } = useWorkspace();
  const [metric, setMetric] = useState<"power" | "score">("power");
  const members = analysis.power?.members ?? [];
  const sum = (stat: (typeof STATS)[number]) => members.reduce((total, member) => total + member.stats[stat].total, 0);
  const results = songs.map((song) => {
    const run = analyzeTeam(workspace, team, song.id);
    return { song, power: run.power?.total ?? 0, estimate: estimateSong(run, team.difficulty) };
  });
  const rows = results
    .flatMap(({ song, power, estimate }) => {
      if (metric === "power") return [{ key: song.id, label: song.title, value: power, current: song.id === team.songId }];
      return typeof estimate === "string" ? [] : [{ key: song.id, label: song.title, value: estimate.score, current: song.id === team.songId, detail: `Between ${number(estimate.lowest)} and ${number(estimate.highest)} depending on note order` }];
    })
    .sort((a, b) => b.value - a.value);
  const skipped = metric === "score" ? results.length - rows.length : 0;
  const saves = workspace.activity.filter((entry) => entry.teamId === team.id && entry.action === "saved" && entry.totalPower !== null).map((entry) => ({ at: entry.at, value: entry.totalPower! }));

  return (
    <Panel title="Performance Analytics">
      {members.length === 0 ? <p className="text-soft">Add a member with base stats to see where the team's power comes from.</p> : (
        <div className="grid gap-x-10 gap-y-8 md:grid-cols-2">
          <div>
            <h3 className="mb-3 font-semibold">Power by stat</h3>
            <Bars label="Power by stat" rows={STATS.map((stat, index) => ({ key: stat, label: STAT_NAME[stat], value: sum(stat), color: `var(--chart-${index + 1})` }))} />
          </div>
          <div>
            <h3 className="mb-3 font-semibold">Power by source</h3>
            <Bars label="Power by source" rows={SOURCES.map(({ key, label }) => ({ key, label, value: sourceTotal(members, key) }))} />
          </div>
          <div>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-semibold">Across songs</h3>
              <Segmented label="Compare songs by" value={metric} options={[{ value: "power", label: "Power" }, { value: "score", label: "Estimated score" }]} onValue={setMetric} />
            </div>
            {songs.length === 0 ? <p className="text-soft">Add songs in <Link href="/songs" className="text-violet underline">Songs & Charts</Link> to compare them with this team.</p>
              : rows.length > 0 ? <Bars label={metric === "power" ? "Total Power by song" : `Estimated ${team.difficulty} score by song`} rows={rows.slice(0, 10)} /> : null}
            {rows.length > 10 && <p className="mt-2 text-sm text-soft">Top 10 of {rows.length} songs</p>}
            {skipped > 0 && <p className="mt-2 text-sm text-soft">{analysis.complete ? `${skipped} ${skipped === 1 ? "song is" : "songs are"} missing ${team.difficulty} chart numbers.` : "Estimated scores need five complete members."}</p>}
          </div>
          <div>
            <h3 className="mb-3 font-semibold">Total Power over time</h3>
            {saves.length >= 2 ? <Trend points={saves} label="Total Power at each save" /> : <p className="text-soft">Each save of a complete team adds a point here. {saves.length === 1 ? "One more save starts the line." : "Two saves start the line."}</p>}
          </div>
        </div>
      )}
    </Panel>
  );
}
