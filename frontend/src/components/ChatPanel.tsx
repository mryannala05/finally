"use client";

import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { price, quantity } from "@/lib/format";
import type { ChatMessage } from "@/lib/types";

export function describeActions(actions: ChatMessage["actions"]): { text: string; ok: boolean }[] {
  if (!actions) return [];
  const watch = (actions.watchlist_changes ?? []).map((w) => {
    const ok = w.status === "ok";
    const done = w.action === "add" ? `Added ${w.ticker} to watchlist` : `Removed ${w.ticker} from watchlist`;
    return { ok, text: ok ? done : `Couldn't ${w.action} ${w.ticker}: ${w.error?.message ?? "failed"}` };
  });
  const trades = (actions.trades ?? []).map((t) => {
    const ok = t.status === "ok";
    const what = `${quantity(t.quantity)} ${t.ticker}`;
    const done = `${t.side === "buy" ? "Bought" : "Sold"} ${what} at ${price(t.price)}`;
    return { ok, text: ok ? done : `Couldn't ${t.side} ${what}: ${t.error?.message ?? "failed"}` };
  });
  return [...watch, ...trades];
}

const SUGGESTIONS = ["How is my portfolio doing?", "Buy 5 AAPL", "Add PYPL to my watchlist"];

interface Props {
  onActions: () => void; // portfolio or watchlist may have changed
  onCollapse: () => void;
}

export default function ChatPanel({ onActions, onCollapse }: Props) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const log = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    api
      .chatHistory()
      .then(({ messages: history }) => {
        if (!active) return;
        // keep anything sent while history was still loading
        setMessages((now) => [...history, ...now.filter((m) => !history.some((h) => h.id === m.id))]);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight });
  }, [messages, loading]);

  const send = async (event: React.FormEvent) => {
    event.preventDefault();
    const text = input.trim();
    if (!text || loading) return;
    const pending: ChatMessage = {
      id: `pending-${Date.now()}`,
      role: "user",
      content: text,
      actions: null,
      created_at: new Date().toISOString(),
    };
    setMessages((m) => [...m, pending]);
    setInput("");
    setError("");
    setLoading(true);
    try {
      const reply = await api.chat(text);
      setMessages((m) => [...m, reply]);
      if (describeActions(reply.actions).length) onActions();
    } catch (e) {
      // Nothing was stored, so take the message back and keep the text for a resend.
      setMessages((m) => m.filter((x) => x.id !== pending.id));
      setInput((typed) => typed || text);
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <aside className="flex h-full min-h-0 flex-col bg-panel" aria-label="AI assistant">
      <header className="flex h-8 shrink-0 items-center justify-between border-b border-line px-3">
        <h2 className="font-semibold">
          Ask <span className="text-accent">FinAlly</span>
        </h2>
        <button type="button" onClick={onCollapse} className="text-xs text-muted hover:text-text">
          Hide
        </button>
      </header>

      <div ref={log} className="scroll flex-1 space-y-3 p-3" aria-live="polite">
        {messages.length === 0 && !loading && (
          <div className="space-y-2 text-muted">
            <p>Ask about your positions, or tell FinAlly to trade. Orders it places fill immediately.</p>
            {SUGGESTIONS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setInput(s)}
                className="block w-full rounded-sm border border-line px-2 py-1 text-left text-text hover:border-blue"
              >
                {s}
              </button>
            ))}
          </div>
        )}
        {messages.map((m) => (
          <div
            key={m.id}
            data-testid={`chat-message-${m.role}`}
            className={m.role === "user" ? "ml-8 rounded-md bg-raised px-3 py-2" : "border-l-2 border-blue pl-3"}
          >
            <p className="whitespace-pre-wrap break-words">{m.content}</p>
            {describeActions(m.actions).map((a, i) => (
              <p
                key={i}
                data-testid="chat-action"
                data-status={a.ok ? "ok" : "failed"}
                className={`mt-1.5 rounded-sm border px-2 py-1 text-xs ${a.ok ? "border-up/40 text-up" : "border-down/40 text-down"}`}
              >
                {a.text}
              </p>
            ))}
          </div>
        ))}
        {loading && (
          <p data-testid="chat-loading" role="status" className="animate-pulse text-muted">
            FinAlly is thinking…
          </p>
        )}
      </div>

      {error && (
        <p role="alert" data-testid="chat-error" className="px-3 py-1 text-xs text-down">
          {error}
        </p>
      )}
      <form onSubmit={send} className="flex gap-2 border-t border-line p-2">
        <input
          data-testid="chat-input"
          aria-label="Message FinAlly"
          placeholder="Message FinAlly"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          className="field flex-1"
        />
        <button type="submit" data-testid="chat-send" disabled={loading || !input.trim()} className="btn-submit">
          Send
        </button>
      </form>
    </aside>
  );
}
