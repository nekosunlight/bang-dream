"use client";

import { useEffect, useRef, useState } from "react";
import { number } from "./ui.tsx";

export interface BarRow {
  key: string;
  label: string;
  value: number;
  /** Any CSS color. Leave out for the default single hue. */
  color?: string;
  /** Extra detail, shown on hover and read out with the row. */
  detail?: string;
  current?: boolean;
}

/** Horizontal bars with the value at the end of each row. */
export function Bars({ rows, max, format = number, label }: { rows: BarRow[]; max?: number; format?: (value: number) => string; label: string }) {
  const top = max ?? Math.max(1, ...rows.map((row) => row.value));
  return (
    <ul aria-label={label} className="space-y-3">
      {rows.map((row) => (
        <li key={row.key} title={row.detail} className="group">
          <div className="mb-1 flex items-baseline justify-between gap-3">
            <span className={`min-w-0 truncate ${row.current ? "font-semibold" : ""}`}>{row.label}{row.current && <span className="font-normal text-soft"> (selected)</span>}</span>
            <span className="tabular-nums">{format(row.value)}</span>
          </div>
          <div className="h-2.5">
            <div className="h-full rounded-r transition-[width] duration-300 group-hover:brightness-125" style={{ width: `${Math.min(100, (row.value / top) * 100)}%`, minWidth: row.value > 0 ? 2 : 0, background: row.color ?? "var(--chart-1)" }} />
          </div>
          {row.detail && <span className="sr-only">{row.detail}</span>}
        </li>
      ))}
    </ul>
  );
}

export function TargetMeter({ value, target }: { value: number; target: number }) {
  const reached = value >= target;
  const share = Math.floor((value / target) * 100);
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between gap-3">
        <span className="tabular-nums">{share}% of target</span>
        <span className={reached ? "text-success" : "text-soft"}>{reached ? `${number(value - target)} over` : `${number(target - value)} to go`}</span>
      </div>
      <div role="meter" aria-label="Total Power against target" aria-valuemin={0} aria-valuemax={target} aria-valuenow={Math.min(value, target)} className="h-2.5 overflow-hidden rounded bg-raised">
        <div className="h-full rounded-r transition-[width] duration-300" style={{ width: `${Math.min(100, share)}%`, background: reached ? "var(--success)" : "var(--chart-1)" }} />
      </div>
    </div>
  );
}

function niceTicks(low: number, high: number): number[] {
  const span = Math.max(1, high - low);
  const rough = span / 3;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = Math.max(1, ([1, 2, 5, 10].find((n) => n * power >= rough) ?? 10) * power);
  const ticks: number[] = [];
  for (let tick = Math.floor(low / step) * step; tick < high + step; tick += step) ticks.push(tick);
  return ticks;
}

const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 });

export interface TrendPoint { at: string; value: number }

/** One series over time, one step per save. The axis does not start at zero. */
export function Trend({ points, label }: { points: TrendPoint[]; label: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [active, setActive] = useState<number | null>(null);
  useEffect(() => {
    if (!box.current) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry!.contentRect.width));
    observer.observe(box.current);
    return () => observer.disconnect();
  }, []);

  const height = 200;
  const pad = { top: 14, right: 16, bottom: 26, left: 56 };
  const values = points.map((point) => point.value);
  const ticks = niceTicks(Math.min(...values), Math.max(...values));
  const low = ticks[0]!;
  const high = ticks.at(-1)!;
  const x = (index: number) => pad.left + (index / Math.max(1, points.length - 1)) * (width - pad.left - pad.right);
  const y = (value: number) => pad.top + (1 - (value - low) / (high - low)) * (height - pad.top - pad.bottom);
  const time = (at: string) => new Date(at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  const shown = active === null ? null : points[active];

  return (
    <div>
      <div ref={box} className="relative" onPointerLeave={() => setActive(null)}>
        <svg role="img" aria-label={`${label}. The table below lists every value.`} width={width} height={height} className="block"
          onPointerMove={(event) => {
            const left = event.clientX - event.currentTarget.getBoundingClientRect().left - pad.left;
            const index = Math.round((left / (width - pad.left - pad.right)) * (points.length - 1));
            setActive(Math.max(0, Math.min(points.length - 1, index)));
          }}>
          {width > 0 && (
            <>
              {ticks.map((tick) => (
                <g key={tick}>
                  <line x1={pad.left} x2={width - pad.right} y1={y(tick)} y2={y(tick)} stroke="var(--line)" />
                  <text x={pad.left - 8} y={y(tick)} dy="0.32em" textAnchor="end" fontSize="12" fill="var(--soft)">{compact.format(tick)}</text>
                </g>
              ))}
              <text x={pad.left} y={height - 6} fontSize="12" fill="var(--soft)">First save</text>
              <text x={width - pad.right} y={height - 6} textAnchor="end" fontSize="12" fill="var(--soft)">Latest</text>
              {active !== null && <line x1={x(active)} x2={x(active)} y1={pad.top} y2={height - pad.bottom} stroke="var(--soft)" />}
              <polyline points={points.map((point, index) => `${x(index)},${y(point.value)}`).join(" ")} fill="none" stroke="var(--chart-1)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
              {points.map((point, index) => <circle key={index} cx={x(index)} cy={y(point.value)} r={index === active ? 6 : 4} fill="var(--chart-1)" stroke="var(--card)" strokeWidth="2" />)}
            </>
          )}
        </svg>
        {shown && active !== null && (
          <div className="pointer-events-none absolute top-0 rounded-control border border-line bg-raised px-3 py-2 text-sm shadow-lg" style={x(active) > width / 2 ? { right: width - x(active) + 10 } : { left: x(active) + 10 }}>
            <p className="font-semibold tabular-nums">{number(shown.value)}</p>
            <p className="text-soft">{time(shown.at)}</p>
          </div>
        )}
      </div>
      <details className="mt-2">
        <summary className="inline-block py-1 text-sm text-soft hover:text-ink">Show as table</summary>
        <table className="mt-1 w-full text-sm">
          <thead className="text-left text-soft"><tr><th className="py-1 font-normal">Saved</th><th className="py-1 text-right font-normal">Total Power</th></tr></thead>
          <tbody>{points.map((point, index) => <tr key={index} className="border-t border-line"><td className="py-1">{time(point.at)}</td><td className="py-1 text-right tabular-nums">{number(point.value)}</td></tr>)}</tbody>
        </table>
      </details>
    </div>
  );
}
