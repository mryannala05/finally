"use client";

import { useEffect, useState } from "react";
import { money, price, quantity as formatQuantity } from "@/lib/format";
import type { Side, TradeResponse } from "@/lib/types";

interface Props {
  selected: string | null;
  currentPrice: (ticker: string) => number | null;
  onTrade: (ticker: string, side: Side, quantity: number) => Promise<TradeResponse>;
}

export default function TradeBar({ selected, currentPrice, onTrade }: Props) {
  const [ticker, setTicker] = useState("");
  const [amount, setAmount] = useState("");
  const [error, setError] = useState("");
  const [fill, setFill] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (selected) setTicker(selected);
  }, [selected]);

  const symbol = ticker.trim().toUpperCase();
  const last = symbol ? currentPrice(symbol) : null;
  const count = Number(amount);

  const submit = async (side: Side) => {
    setFill("");
    if (!symbol) return setError("Enter a ticker.");
    if (!(count > 0)) return setError("Enter a quantity greater than 0.");
    setError("");
    setBusy(true);
    try {
      const { trade } = await onTrade(symbol, side, count);
      const verb = trade.side === "buy" ? "Bought" : "Sold";
      setFill(`${verb} ${formatQuantity(trade.quantity)} ${trade.ticker} at ${price(trade.price)}`);
      setAmount("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="area-trade flex min-w-0 flex-wrap items-center gap-2 bg-panel px-3 py-2">
      <span className="font-semibold">Market order</span>
      <input
        data-testid="trade-ticker"
        aria-label="Order ticker"
        placeholder="Ticker"
        value={ticker}
        maxLength={8}
        onChange={(e) => setTicker(e.target.value.toUpperCase())}
        className="field w-24"
      />
      <input
        data-testid="trade-quantity"
        aria-label="Order quantity"
        placeholder="Quantity"
        type="number"
        min="0"
        step="any"
        value={amount}
        onChange={(e) => setAmount(e.target.value)}
        className="field num w-28"
      />
      <button type="button" data-testid="trade-buy" disabled={busy} onClick={() => submit("buy")} className="btn-submit border-b-2 border-up">
        Buy
      </button>
      <button type="button" data-testid="trade-sell" disabled={busy} onClick={() => submit("sell")} className="btn-submit border-b-2 border-down">
        Sell
      </button>
      {last != null && count > 0 && <span className="num text-xs text-muted">about {money(last * count)}</span>}
      {error && (
        <span role="alert" data-testid="trade-error" className="text-down">
          {error}
        </span>
      )}
      {fill && (
        <span role="status" className="text-up">
          {fill}
        </span>
      )}
    </div>
  );
}
