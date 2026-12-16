"use client";

import { AreaSeries, ColorType, createChart, type ISeriesApi, type UTCTimestamp } from "lightweight-charts";
import { useEffect, useRef } from "react";
import type { Point } from "@/lib/types";

const clock = (seconds: number) =>
  new Date(seconds * 1000).toLocaleTimeString([], { hourCycle: "h23" });

interface Props {
  points: Point[];
  color: string; // #rrggbb
  seriesKey?: string; // refit the time axis when this changes
  /** Always show the whole series, without scrolling or zooming. */
  fixed?: boolean;
}

export default function TimeChart({ points, color, seriesKey = "", fixed = false }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const chart = useRef<ReturnType<typeof createChart> | null>(null);
  const series = useRef<ISeriesApi<"Area"> | null>(null);

  useEffect(() => {
    const instance = createChart(host.current!, {
      autoSize: true,
      // Lightweight Charts only keeps the first and last time labels inside the
      // axis (instead of clipping them) when scrolling and scaling are both off.
      handleScroll: !fixed,
      handleScale: !fixed,
      layout: {
        background: { type: ColorType.Solid, color: "transparent" },
        textColor: "#8490a1",
        fontFamily: "IBM Plex Mono, monospace",
        fontSize: 11,
        attributionLogo: false,
      },
      grid: { vertLines: { color: "#1c2430" }, horzLines: { color: "#1c2430" } },
      rightPriceScale: { borderColor: "#2a3441" },
      timeScale: {
        borderColor: "#2a3441",
        timeVisible: true,
        secondsVisible: true,
        lockVisibleTimeRangeOnResize: fixed,
        minBarSpacing: fixed ? 0.01 : 0.5, // lets a long history fit a narrow panel
        tickMarkFormatter: (time: number) => clock(time),
      },
      localization: { timeFormatter: (time: number) => clock(time) },
    });
    chart.current = instance;
    series.current = instance.addSeries(AreaSeries, {
      lineColor: color,
      lineWidth: 2,
      topColor: `${color}55`,
      bottomColor: `${color}05`,
    });
    return () => {
      instance.remove();
      chart.current = null;
      series.current = null;
    };
  }, [color, fixed]);

  useEffect(() => {
    series.current?.setData(points.map((p) => ({ time: p.time as UTCTimestamp, value: p.value })));
  }, [points, color, fixed]);

  // A fixed chart refits on every change; otherwise only while the series is short.
  const fitLength = fixed ? points : points.length < 200 ? points.length : -1;
  useEffect(() => {
    chart.current?.timeScale().fitContent();
  }, [seriesKey, fitLength]);

  return <div ref={host} className="absolute inset-0" />;
}
