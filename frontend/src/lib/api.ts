import type { ChatMessage, Portfolio, Side, Snapshot, TradeResponse, WatchlistEntry } from "./types";

export class ApiError extends Error {
  constructor(
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

async function request<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError("network", "Can't reach the server. Check that it is running, then retry.");
  }
  const data = await response.json().catch(() => null);
  if (!response.ok || data === null) {
    throw new ApiError(
      data?.error?.code ?? "http_error",
      data?.error?.message ?? `Request failed (${response.status}).`,
    );
  }
  return data as T;
}

export const api = {
  portfolio: () => request<Portfolio>("/api/portfolio"),
  history: () => request<{ snapshots: Snapshot[] }>("/api/portfolio/history"),
  trade: (ticker: string, side: Side, quantity: number) =>
    request<TradeResponse>("/api/portfolio/trade", "POST", { ticker, side, quantity }),
  watchlist: () => request<{ watchlist: WatchlistEntry[] }>("/api/watchlist"),
  addTicker: (ticker: string) => request<WatchlistEntry>("/api/watchlist", "POST", { ticker }),
  removeTicker: (ticker: string) =>
    request<{ ticker: string }>(`/api/watchlist/${encodeURIComponent(ticker)}`, "DELETE"),
  chatHistory: () => request<{ messages: ChatMessage[] }>("/api/chat/history"),
  chat: (message: string) => request<ChatMessage>("/api/chat", "POST", { message }),
};
