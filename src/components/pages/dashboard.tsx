"use client";

import { ArrowRight, FolderOpen, History, Library, Trash2, UsersRound } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { analyzeTeam } from "../../services/team-analysis.ts";
import { LEADER_POSITION } from "../../services/team-validation.ts";
import { addExample, deleteTeam, type TeamRecord } from "../../services/workspace.ts";
import { PageHeader } from "../shell.tsx";
import { Button, EmptyState, IconButton, number, Panel } from "../ui.tsx";
import { useWorkspace } from "../workspace-provider.tsx";

const LINK = "inline-flex min-h-10 items-center justify-center gap-2 rounded-control bg-violet px-3.5 font-semibold text-on-violet hover:bg-violet-deep hover:text-white pointer-coarse:min-h-11";

export function Dashboard() {
  const { workspace, region, team: current, teams, cards, snapshots, songs, update, updateTeam } = useWorkspace();
  const router = useRouter();
  const activity = workspace.activity.filter((entry) => entry.region === region).slice(-8).reverse();
  const saved = teams.find((item) => item.id === current.id);
  const changed = saved ? JSON.stringify(saved) !== JSON.stringify(current) : current.slots.some((slot) => slot.cardId !== null);
  const analysis = analyzeTeam(workspace, current);
  const counted = analysis.power?.members.length ?? 0;
  const started = cards.some((card) => card.owned) || snapshots.some((item) => item.owned) || teams.length > 0;

  const open = (team: TeamRecord) => {
    if (team.id !== current.id) {
      if (changed && !window.confirm(`${current.name || "The open team"} has changes that are not saved. Leave them?`)) return;
      updateTeam(() => team);
    }
    router.push("/team-builder");
  };
  const facts = [
    { label: "Saved teams", value: teams.length },
    { label: "Owned cards", value: cards.filter((card) => card.owned).length },
    { label: "Owned Snapshots", value: snapshots.filter((item) => item.owned).length },
    { label: "Songs", value: songs.length },
  ];

  return (
    <>
      <PageHeader title="Dashboard" subtitle="Your teams and collection at a glance." />
      {!started ? (
        <Panel>
          <EmptyState icon={UsersRound} title="Start with the cards you own" actions={<><Link href="/cards" className={LINK}><Library size={18} aria-hidden />Set up your cards</Link>{region === "GLOBAL" && <Button onClick={() => { update(addExample); router.push("/team-builder"); }}>Load published example</Button>}</>}>
            Tick the cards you own and set their level, then build a team and see where every point of Total Power comes from. The example is one member from a published guide.
          </EmptyState>
        </Panel>
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(18rem,1fr)]">
          <div className="space-y-4">
            <Panel>
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <p className="text-soft">{current.name || "Unnamed team"}{changed && ", not saved"}</p>
                  <p className="text-5xl font-bold tabular-nums tracking-tight">{analysis.power ? number(analysis.power.total) : "Unavailable"}</p>
                  <p className="mt-1 text-soft">Total Power, {counted} of 5 members counted</p>
                </div>
                <Link href="/team-builder" className={LINK}>Open Team Builder<ArrowRight size={18} aria-hidden /></Link>
              </div>
            </Panel>
            <Panel title="Saved teams">
              {teams.length === 0 ? <EmptyState icon={FolderOpen} title="No saved teams yet">Save a team in Team Builder and it will be listed here.</EmptyState> : (
                <ul className="divide-y divide-line">
                  {teams.map((team) => {
                    const run = analyzeTeam(workspace, team);
                    const leader = run.cards[LEADER_POSITION - 1];
                    return (
                      <li key={team.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                        <div className="min-w-0 flex-1 basis-48"><h3 className="truncate font-semibold">{team.name}</h3><p className="truncate text-sm text-soft">{leader ? `Leader: ${leader.character}` : "No Leader"}{run.song && `, ${run.song.title}`}</p></div>
                        <p className="text-right tabular-nums">{run.power ? number(run.power.total) : "Unavailable"}{!run.complete && <span className="block text-sm text-soft">{run.power?.members.length ?? 0} of 5 counted</span>}</p>
                        <div className="flex gap-1"><Button onClick={() => open(team)}>Open</Button><IconButton label={`Delete ${team.name}`} icon={Trash2} onClick={() => { if (window.confirm(`Delete ${team.name}?`)) update((w) => deleteTeam(w, team.id, new Date().toISOString())); }} /></div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Panel>
          </div>
          <div className="space-y-4">
            <Panel title="Collection">
              <dl className="divide-y divide-line">{facts.map(({ label, value }) => <div key={label} className="flex justify-between py-2"><dt className="text-soft">{label}</dt><dd className="font-semibold tabular-nums">{number(value)}</dd></div>)}</dl>
            </Panel>
            <Panel title="Recent activity">
              {activity.length === 0 ? <EmptyState icon={History} title="Nothing yet">Saving or deleting a team is recorded here.</EmptyState> : (
                <ul className="space-y-3">
                  {activity.map((entry, index) => (
                    <li key={index}>
                      <p>{entry.action === "saved" ? "Saved" : "Deleted"} <span className="font-semibold">{entry.teamName}</span>{entry.totalPower !== null && <span className="tabular-nums text-soft"> at {number(entry.totalPower)}</span>}</p>
                      <time dateTime={entry.at} className="text-sm text-soft">{new Date(entry.at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}</time>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </div>
        </div>
      )}
    </>
  );
}
