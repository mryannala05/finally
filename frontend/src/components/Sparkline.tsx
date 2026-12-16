import { Line, LineChart, YAxis } from "recharts";
import type { Point } from "@/lib/types";

export default function Sparkline({ points }: { points: Point[] }) {
  const data = points.slice(-120);
  if (data.length < 2) return <div className="h-6 w-20" aria-hidden />;
  const rising = data[data.length - 1].value >= data[0].value;
  return (
    <LineChart width={80} height={24} data={data} margin={{ top: 2, right: 1, bottom: 2, left: 1 }}>
      <YAxis hide domain={["dataMin", "dataMax"]} />
      <Line
        dataKey="value"
        stroke={rising ? "var(--color-up)" : "var(--color-down)"}
        strokeWidth={1.25}
        dot={false}
        isAnimationActive={false}
      />
    </LineChart>
  );
}
