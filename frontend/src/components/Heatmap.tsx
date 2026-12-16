"use client";

import { useEffect, useRef, useState } from "react";
import { Treemap } from "recharts";
import { percent } from "@/lib/format";
import type { Position } from "@/lib/types";
import Panel from "./Panel";

/** Green for profit, red for loss; stronger as the move approaches 5%. */
export function pnlColor(pnlPercent: number): string {
  if (Math.abs(pnlPercent) < 0.005) return "#3a4453";
  const strength = Math.round(35 + 65 * Math.min(Math.abs(pnlPercent) / 5, 1));
  const base = pnlPercent > 0 ? "#1f9d63" : "#d23f4f";
  return `color-mix(in srgb, ${base} ${strength}%, #27303d)`;
}

interface CellProps {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  depth?: number;
  name?: string;
  pnl?: number;
  onSelect: (ticker: string) => void;
}

function Cell({ x = 0, y = 0, width = 0, height = 0, depth, name, pnl = 0, onSelect }: CellProps) {
  if (depth !== 1 || !name) return <g />;
  const labelled = width > 34 && height > 16;
  const middle = x + width / 2;
  return (
    <g data-testid={`heatmap-cell-${name}`} onClick={() => onSelect(name)} className="cursor-pointer">
      <rect x={x} y={y} width={width} height={height} fill={pnlColor(pnl)} stroke="#121821" strokeWidth={2} />
      {labelled && (
        <text x={middle} y={y + height / 2 + (height > 34 ? -3 : 4)} textAnchor="middle" fill="#fff" fontSize={12} fontWeight={600}>
          {name}
        </text>
      )}
      {labelled && height > 34 && (
        <text x={middle} y={y + height / 2 + 13} textAnchor="middle" fill="#fff" fontSize={10} className="num">
          {percent(pnl)}
        </text>
      )}
    </g>
  );
}

function useSize() {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 400, height: 200 });
  useEffect(() => {
    const element = ref.current!;
    const observer = new ResizeObserver(() => {
      const { clientWidth: width, clientHeight: height } = element;
      if (width && height) setSize({ width, height });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, size] as const;
}

interface Props {
  positions: Position[];
  onSelect: (ticker: string) => void;
}

export default function Heatmap({ positions, onSelect }: Props) {
  const [ref, size] = useSize();
  const data = positions.map((p) => ({ name: p.ticker, size: p.market_value, pnl: p.unrealized_pnl_percent }));

  return (
    <Panel title="Heatmap" aside="size is weight, color is P&L" className="area-heat">
      <div ref={ref} className="relative min-h-0 flex-1 overflow-hidden" data-testid="heatmap">
        {data.length > 0 ? (
          <div className="absolute inset-0">
            <Treemap
              width={size.width}
              height={size.height}
              data={data}
              dataKey="size"
              isAnimationActive={false}
              content={<Cell onSelect={onSelect} />}
            />
          </div>
        ) : (
          <p className="absolute inset-0 grid place-items-center p-4 text-center text-muted">
            Buy shares to see your positions here.
          </p>
        )}
      </div>
    </Panel>
  );
}
