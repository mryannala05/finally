"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";
import { revalue } from "@/lib/portfolio";
import { usePriceStream } from "@/lib/usePriceStream";
import type { Portfolio, Side, Snapshot, WatchlistEntry } from "@/lib/types";
import ChatPanel from "./ChatPanel";
import Header from "./Header";
import Heatmap from "./Heatmap";
import MainChart from "./MainChart";
import PnlChart from "./PnlChart";
import PositionsTable from "./PositionsTable";
import TradeBar from "./TradeBar";
import Watchlist from "./Watchlist";

export const REFRESH_MS = 10_000;

export default function Terminal() {
  const market = usePriceStream();
  const [portfolio, setPortfolio] = useState<Portfolio | null>(null);
  const [snapshots, setSnapshots] = useState<Snapshot[]>([]);
  const [watchlist, setWatchlist] = useState<WatchlistEntry[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [chatOpen, setChatOpen] = useState(true);

  // A failed refresh keeps the last data; the next one retries.
  const refresh = useCallback(async () => {
    await Promise.allSettled([
      api.portfolio().then(setPortfolio),
      api.history().then((r) => setSnapshots(r.snapshots)),
      api.watchlist().then((r) => setWatchlist(r.watchlist)),
    ]);
  }, []);

  useEffect(() => {
    void refresh();
    const timer = setInterval(refresh, REFRESH_MS);
    return () => clearInterval(timer);
  }, [refresh]);

  // Refetch as soon as the stream comes back, e.g. after a server restart.
  useEffect(() => {
    if (market.status === "connected") void refresh();
  }, [market.status, refresh]);

  useEffect(() => {
    if (!selected && watchlist.length) setSelected(watchlist[0].ticker);
  }, [selected, watchlist]);

  const live = useMemo(() => portfolio && revalue(portfolio, market.prices), [portfolio, market.prices]);
  const positions = live?.positions ?? [];

  const trade = async (ticker: string, side: Side, quantity: number) => {
    const result = await api.trade(ticker, side, quantity);
    await refresh();
    return result;
  };

  return (
    <div className="flex min-h-screen flex-col xl:h-screen xl:overflow-hidden">
      <Header portfolio={live} status={market.status} chatOpen={chatOpen} onOpenChat={() => setChatOpen(true)} />
      <main className={`workspace ${chatOpen ? "with-chat" : ""}`}>
        <Watchlist
          entries={watchlist}
          market={market}
          selected={selected}
          onSelect={setSelected}
          onAdd={async (t) => {
            await api.addTicker(t);
            await refresh();
          }}
          onRemove={async (t) => {
            await api.removeTicker(t);
            await refresh();
          }}
        />
        <MainChart ticker={selected} market={market} />
        <TradeBar selected={selected} currentPrice={(t) => market.prices[t]?.price ?? null} onTrade={trade} />
        <Heatmap positions={positions} onSelect={setSelected} />
        <PnlChart snapshots={snapshots} />
        <PositionsTable positions={positions} onSelect={setSelected} />
        {/* Kept mounted when hidden so the conversation and any pending reply survive. */}
        <div className={chatOpen ? "area-chat min-h-0" : "hidden"}>
          <ChatPanel onActions={refresh} onCollapse={() => setChatOpen(false)} />
        </div>
      </main>
    </div>
  );
}
