import { useMemo } from "react";
import { addPoint } from "@/lib/portfolio";
import type { Point, Snapshot } from "@/lib/types";
import Panel from "./Panel";
import TimeChart from "./TimeChart";

export const toPoints = (snapshots: Snapshot[]) =>
  snapshots.reduce<Point[]>((series, s) => addPoint(series, Date.parse(s.recorded_at) / 1000, s.total_value), []);

export default function PnlChart({ snapshots }: { snapshots: Snapshot[] }) {
  const points = useMemo(() => toPoints(snapshots), [snapshots]);
  return (
    <Panel title="Portfolio value" aside="last 24 hours" className="area-pnl">
      <div className="relative min-h-0 flex-1" data-testid="pnl-chart" data-points={points.length}>
        <TimeChart points={points} color="#ecad0a" fixed />
        {points.length === 0 && (
          <p className="absolute inset-0 grid place-items-center p-4 text-center text-muted">
            The first value is recorded within 30 seconds.
          </p>
        )}
      </div>
    </Panel>
  );
}
