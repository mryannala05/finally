"use client";

import { useState } from "react";
import { percent, tone } from "@/lib/format";
import type { MarketState } from "@/lib/usePriceStream";
import type { WatchlistEntry } from "@/lib/types";
import Panel from "./Panel";
import PriceCell from "./PriceCell";
import Sparkline from "./Sparkline";

interface Props {
  entries: WatchlistEntry[];
  market: MarketState;
  selected: string | null;
  onSelect: (ticker: string) => void;
  onAdd: (ticker: string) => Promise<void>;
  onRemove: (ticker: string) => Promise<void>;
}

export default function Watchlist({ entries, market, selected, onSelect, onAdd, onRemove }: Props) {
  const [input, setInput] = useState("");
  const [error, setError] = useState("");

  const run = async (action: Promise<void>) => {
    setError("");
    try {
      await action;
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    }
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const ticker = input.trim().toUpperCase();
    if (ticker && (await run(onAdd(ticker)))) setInput("");
  };

  return (
    <Panel title="Watchlist" aside="change since page load" data-testid="watchlist" className="area-watch">
      <div className="scroll flex-1">
        <table className="w-full">
          <thead className="sr-only">
            <tr>
              <th>Ticker</th>
              <th>Trend</th>
              <th>Price</th>
              <th>Change</th>
              <th>Remove</th>
            </tr>
          </thead>
          <tbody>
            {entries.map(({ ticker, price }) => {
              const current = market.prices[ticker]?.price ?? price;
              const first = market.first[ticker];
              const change = first && current != null ? ((current - first) / first) * 100 : null;
              const active = ticker === selected;
              return (
                <tr
                  key={ticker}
                  data-testid={`watchlist-row-${ticker}`}
                  aria-selected={active}
                  onClick={() => onSelect(ticker)}
                  className={`group h-10 cursor-pointer border-b border-line/60 hover:bg-raised ${active ? "bg-raised" : ""}`}
                >
                  <td className={`border-l-2 pl-2.5 ${active ? "border-accent text-accent" : "border-transparent"}`}>
                    <button type="button" className="font-semibold">
                      {ticker}
                    </button>
                  </td>
                  <td className="w-20">
                    <Sparkline points={market.history[ticker] ?? []} />
                  </td>
                  <td className="text-right">
                    <PriceCell value={current} testId={`price-${ticker}`} />
                  </td>
                  <td className={`num w-16 text-right text-xs ${tone(change)}`}>{percent(change)}</td>
                  <td className="w-7 text-center">
                    <button
                      type="button"
                      data-testid={`watchlist-remove-${ticker}`}
                      aria-label={`Remove ${ticker} from watchlist`}
                      title={`Remove ${ticker}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        void run(onRemove(ticker));
                      }}
                      className="text-muted opacity-40 hover:text-down focus:opacity-100 group-hover:opacity-100"
                    >
                      ×
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {entries.length === 0 && <p className="p-3 text-muted">Add a ticker below to start watching it.</p>}
      </div>
      {error && (
        <p role="alert" className="px-3 py-1 text-xs text-down">
          {error}
        </p>
      )}
      <form onSubmit={submit} className="flex gap-2 border-t border-line p-2">
        <input
          data-testid="watchlist-input"
          aria-label="Ticker to add"
          placeholder="Add ticker"
          value={input}
          maxLength={8}
          onChange={(e) => setInput(e.target.value.toUpperCase())}
          className="field flex-1"
        />
        <button type="submit" data-testid="watchlist-add" className="btn-submit">
          Add
        </button>
      </form>
    </Panel>
  );
}
