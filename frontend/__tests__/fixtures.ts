import type { Portfolio, PriceUpdate } from "@/lib/types";

export const tick = (ticker: string, price: number, timestamp = 1000): PriceUpdate => ({
  ticker,
  price,
  previous_price: price,
  timestamp,
  change: 0,
  change_percent: 0,
  direction: "flat",
});

export const portfolio: Portfolio = {
  cash_balance: 8100,
  total_value: 10000,
  unrealized_pnl: 0,
  positions: [
    {
      ticker: "AAPL",
      quantity: 10,
      avg_cost: 190,
      current_price: 190,
      market_value: 1900,
      unrealized_pnl: 0,
      unrealized_pnl_percent: 0,
    },
  ],
};
