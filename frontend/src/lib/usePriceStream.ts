"use client";

import { useEffect, useState } from "react";
import { addPoint } from "./portfolio";
import type { Point, PriceUpdate } from "./types";

export type ConnectionState = "connected" | "reconnecting" | "disconnected";

export interface MarketState {
  prices: Record<string, PriceUpdate>;
  history: Record<string, Point[]>; // accumulated since page load
  first: Record<string, number>; // first price seen since page load
}

export const emptyMarket: MarketState = { prices: {}, history: {}, first: {} };

export function applyPrices(state: MarketState, prices: Record<string, PriceUpdate>): MarketState {
  const history = { ...state.history };
  const first = { ...state.first };
  for (const [ticker, update] of Object.entries(prices)) {
    first[ticker] ??= update.price;
    history[ticker] = addPoint(history[ticker] ?? [], update.timestamp, update.price);
  }
  return { prices, history, first };
}

export const RETRY_MS = 3000;

export function usePriceStream(url = "/api/stream/prices") {
  const [market, setMarket] = useState<MarketState>(emptyMarket);
  const [status, setStatus] = useState<ConnectionState>("reconnecting");

  useEffect(() => {
    let source: EventSource;
    let retry: ReturnType<typeof setTimeout> | undefined;

    const connect = () => {
      source = new EventSource(url);
      source.onopen = () => setStatus("connected");
      source.onmessage = (event) => {
        try {
          const prices = JSON.parse(event.data) as Record<string, PriceUpdate>;
          setStatus("connected");
          setMarket((state) => applyPrices(state, prices));
        } catch {
          // ignore a malformed event; the next one replaces it
        }
      };
      source.onerror = () => {
        if (source.readyState === EventSource.CLOSED) {
          // EventSource gives up once CLOSED, so open a new one.
          setStatus("disconnected");
          clearTimeout(retry);
          retry = setTimeout(connect, RETRY_MS);
        } else {
          setStatus("reconnecting");
        }
      };
    };

    connect();
    return () => {
      clearTimeout(retry);
      source.close();
    };
  }, [url]);

  return { ...market, status };
}
