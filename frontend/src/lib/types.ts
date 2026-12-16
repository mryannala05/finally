export interface PriceUpdate {
  ticker: string;
  price: number;
  previous_price: number;
  timestamp: number; // Unix seconds
  change: number;
  change_percent: number;
  direction: "up" | "down" | "flat";
}

export interface Point {
  time: number; // whole Unix seconds, ascending
  value: number;
}

export interface Position {
  ticker: string;
  quantity: number;
  avg_cost: number;
  current_price: number | null;
  market_value: number;
  unrealized_pnl: number;
  unrealized_pnl_percent: number;
}

export interface Portfolio {
  cash_balance: number;
  total_value: number;
  unrealized_pnl: number;
  positions: Position[];
}

export interface Snapshot {
  total_value: number;
  recorded_at: string;
}

export interface WatchlistEntry {
  ticker: string;
  price: number | null;
  added_at: string;
}

export type Side = "buy" | "sell";

export interface ApiErrorBody {
  code: string;
  message: string;
}

export interface TradeResponse {
  trade: { id: string; ticker: string; side: Side; quantity: number; price: number; executed_at: string };
  cash_balance: number;
  position: { ticker: string; quantity: number; avg_cost: number } | null;
}

export interface TradeAction {
  ticker: string;
  side: Side;
  quantity: number;
  status: "ok" | "failed";
  price: number | null;
  error: ApiErrorBody | null;
}

export interface WatchlistAction {
  ticker: string;
  action: "add" | "remove";
  status: "ok" | "failed";
  error: ApiErrorBody | null;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  actions: { watchlist_changes?: WatchlistAction[]; trades?: TradeAction[] } | null;
  created_at: string;
}
