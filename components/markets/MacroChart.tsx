"use client";
import { useState } from "react";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from "recharts";
export interface MacroChartPoint {
  date: string;
  a: number | null;
  b?: number | null;
  aDate?: string;
  bDate?: string;
}
export function MacroChart({
  data,
  a,
  b,
  unitA,
  unitB,
  dual = false,
}: {
  data: MacroChartPoint[];
  a: string;
  b?: string;
  unitA: string;
  unitB?: string;
  dual?: boolean;
}) {
  const [position, setPosition] = useState<number | null>(null);
  const index = Math.min(position ?? data.length - 1, data.length - 1),
    point = data[index];
  if (!data.length)
    return (
      <p className="py-10 text-center text-xs text-fg-muted">
        No aligned observed history is available for this selection.
      </p>
    );
  return (
    <div className="min-w-0">
      <div
        className="mt-3 h-64 w-full text-xs"
        role="img"
        aria-label={`${a}${b ? ` and ${b}` : ""} over observed dates; inspect exact values below`}
      >
        <ResponsiveContainer width="100%" height="100%">
          <LineChart
            data={data}
            margin={{ top: 12, right: dual ? 10 : 20, bottom: 4, left: 0 }}
            accessibilityLayer
          >
            <CartesianGrid stroke="rgb(var(--line))" strokeDasharray="3 4" />
            <XAxis
              dataKey="date"
              minTickGap={35}
              tick={{ fill: "rgb(var(--fg-muted))", fontSize: 10 }}
              tickFormatter={(v) =>
                /^\d{4}-/.test(String(v)) ? String(v).slice(2) : String(v)
              }
            />
            <YAxis
              yAxisId="a"
              width={48}
              domain={["auto", "auto"]}
              tick={{ fill: "rgb(var(--fg-muted))", fontSize: 10 }}
              tickFormatter={(v) =>
                Number(v).toLocaleString(undefined, {
                  notation: "compact",
                  maximumFractionDigits: 1,
                })
              }
            />
            {dual ? (
              <YAxis
                yAxisId="b"
                orientation="right"
                width={48}
                domain={["auto", "auto"]}
                tick={{ fill: "rgb(var(--fg-muted))", fontSize: 10 }}
                tickFormatter={(v) =>
                  Number(v).toLocaleString(undefined, {
                    notation: "compact",
                    maximumFractionDigits: 1,
                  })
                }
              />
            ) : null}
            <Tooltip
              contentStyle={{
                background: "rgb(var(--ink-800))",
                border: "1px solid rgb(var(--line))",
                borderRadius: 8,
                color: "rgb(var(--fg))",
              }}
              formatter={(value: number, name: string) => [
                `${Number(value).toFixed(3)} ${name === a ? unitA : (unitB ?? unitA)}`,
                name,
              ]}
            />
            <Legend />
            <Line
              yAxisId="a"
              name={a}
              dataKey="a"
              stroke="rgb(var(--steel))"
              dot={false}
              isAnimationActive={false}
              connectNulls={false}
            />
            {b ? (
              <Line
                yAxisId={dual ? "b" : "a"}
                name={b}
                dataKey="b"
                stroke="rgb(var(--mizuho))"
                dot={false}
                isAnimationActive={false}
                connectNulls={false}
              />
            ) : null}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <label className="mt-2 block text-[11px] text-fg-muted">
        Inspect observation
        <input
          type="range"
          className="mt-1 min-h-[44px] w-full accent-current"
          aria-label="Inspect chart observation"
          min={0}
          max={Math.max(0, data.length - 1)}
          value={index}
          onChange={(e) => setPosition(Number(e.target.value))}
        />
      </label>
      {point ? (
        <p className="break-words text-xs leading-relaxed text-fg">
          {point.date} · {a}: {point.a?.toFixed(3) ?? "missing"} {unitA}
          {point.aDate ? ` (observed ${point.aDate})` : ""}
          {b
            ? ` · ${b}: ${point.b?.toFixed(3) ?? "missing"} ${unitB ?? unitA}${point.bDate ? ` (observed ${point.bDate})` : ""}`
            : ""}
        </p>
      ) : null}
    </div>
  );
}
