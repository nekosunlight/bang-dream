import type { StatBonuses } from "../engine/power.ts";
import { STATS, type MemberPower } from "../engine/team-power.ts";
import { STAT_NAME } from "./stat-names.ts";
import { number } from "./ui.tsx";

export type Source = "base" | keyof StatBonuses;

export const SOURCES: { key: Source; label: string }[] = [
  { key: "base", label: "Base" },
  { key: "snapshot", label: "Snapshot" },
  { key: "typeLink", label: "Type Link" },
  { key: "bandItems", label: "Band Items" },
  { key: "songAttribute", label: "Song Type" },
  { key: "specialtyTag", label: "Specialty tag" },
  { key: "leader", label: "Leader Skill" },
];

const points = (member: MemberPower, stat: (typeof STATS)[number], source: Source) => (source === "base" ? member.stats[stat].base : member.stats[stat].points[source]);

export const sourceTotal = (members: readonly MemberPower[], source: Source) =>
  members.reduce((sum, member) => sum + STATS.reduce((all, stat) => all + points(member, stat, source), 0), 0);

export function MemberPowerTable({ member, name }: { member: MemberPower; name: string }) {
  const cell = (value: number, key: string) => <td key={key} className={`px-2 py-1.5 ${value === 0 ? "text-soft" : ""}`}>{number(value)}</td>;
  return (
    <div className="relative overflow-x-auto" tabIndex={0} role="region" aria-label={`Power of ${name} by source`}>
      <table className="w-full text-right tabular-nums">
        <thead className="text-sm text-soft">
          <tr><th scope="col" className="py-1.5 pr-3 text-left font-normal">Source</th>{STATS.map((stat) => <th key={stat} scope="col" className="px-2 py-1.5 font-normal">{STAT_NAME[stat]}</th>)}<th scope="col" className="px-2 py-1.5 font-normal">Total</th></tr>
        </thead>
        <tbody>
          {SOURCES.map(({ key, label }) => (
            <tr key={key} className="border-t border-line">
              <th scope="row" className="whitespace-nowrap py-1.5 pr-3 text-left font-normal">{label}</th>
              {STATS.map((stat) => cell(points(member, stat, key), stat))}
              {cell(sourceTotal([member], key), "total")}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t-2 border-violet font-semibold"><th scope="row" className="py-2 pr-3 text-left">Total</th>{STATS.map((stat) => cell(member.stats[stat].total, stat))}{cell(member.total, "total")}</tr>
        </tfoot>
      </table>
    </div>
  );
}
