import type { Point, Portfolio, Position, PriceUpdate } from "./types";

/** Revalue a REST portfolio with the latest streamed prices. */
export function revalue(portfolio: Portfolio, prices: Record<string, PriceUpdate>): Portfolio {
  const positions: Position[] = portfolio.positions.map((p) => {
    const current = prices[p.ticker]?.price ?? p.current_price;
    const value = p.quantity * (current ?? p.avg_cost);
    const cost = p.quantity * p.avg_cost;
    return {
      ...p,
      current_price: current,
      market_value: value,
      unrealized_pnl: value - cost,
      unrealized_pnl_percent: cost ? ((value - cost) / cost) * 100 : 0,
    };
  });
  return {
    cash_balance: portfolio.cash_balance,
    positions,
    total_value: portfolio.cash_balance + positions.reduce((sum, p) => sum + p.market_value, 0),
    unrealized_pnl: positions.reduce((sum, p) => sum + p.unrealized_pnl, 0),
  };
}

/** Lightweight Charts needs unique ascending times: keep the last value of each second. */
export function addPoint(series: Point[], time: number, value: number, cap = 3600): Point[] {
  const second = Math.floor(time);
  const last = series[series.length - 1];
  if (last && second < last.time) return series;
  const next = last && last.time === second ? series.slice(0, -1) : series.slice(-(cap - 1));
  next.push({ time: second, value });
  return next;
}
