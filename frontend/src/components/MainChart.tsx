import { money, percent, tone } from "@/lib/format";
import type { MarketState } from "@/lib/usePriceStream";
import Panel from "./Panel";
import TimeChart from "./TimeChart";

export default function MainChart({ ticker, market }: { ticker: string | null; market: MarketState }) {
  const points = (ticker && market.history[ticker]) || [];
  const current = ticker ? market.prices[ticker]?.price : undefined;
  const first = ticker ? market.first[ticker] : undefined;
  const change = first && current != null ? ((current - first) / first) * 100 : null;

  return (
    <Panel
      className="area-chart"
      title={
        <span className="flex items-baseline gap-3">
          <span className="text-lg text-accent">{ticker ?? "Price"}</span>
          {current != null && <span className="num text-lg">{money(current)}</span>}
          {change != null && <span className={`num text-xs ${tone(change)}`}>{percent(change)}</span>}
        </span>
      }
      aside="since page load"
    >
      <div className="relative min-h-0 flex-1" data-testid="main-chart" data-ticker={ticker ?? ""}>
        <TimeChart points={points} color="#209dd7" seriesKey={ticker ?? ""} />
        {points.length === 0 && (
          <p className="absolute inset-0 grid place-items-center text-muted">
            {ticker ? `Waiting for ${ticker} prices` : "Select a ticker in the watchlist"}
          </p>
        )}
      </div>
    </Panel>
  );
}
