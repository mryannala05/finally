import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import ChatPanel from "@/components/ChatPanel";
import Header from "@/components/Header";
import Heatmap, { pnlColor } from "@/components/Heatmap";
import MainChart from "@/components/MainChart";
import PnlChart from "@/components/PnlChart";
import PositionsTable from "@/components/PositionsTable";
import PriceCell, { FLASH_MS } from "@/components/PriceCell";
import TradeBar from "@/components/TradeBar";
import Watchlist from "@/components/Watchlist";
import { applyPrices, emptyMarket } from "@/lib/usePriceStream";
import { portfolio, tick } from "./fixtures";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("PriceCell", () => {
  it("flashes on an uptick and a downtick, then fades", () => {
    vi.useFakeTimers();
    const { rerender } = render(<PriceCell value={100} testId="p" />);
    const cell = screen.getByTestId("p");
    expect(cell.className).not.toContain("flash-");

    rerender(<PriceCell value={101} testId="p" />);
    expect(cell.className).toContain("flash-up");
    act(() => vi.advanceTimersByTime(FLASH_MS));
    expect(cell.className).not.toContain("flash-");

    rerender(<PriceCell value={99} testId="p" />);
    expect(cell.className).toContain("flash-down");
  });
});

describe("Watchlist", () => {
  const entries = [{ ticker: "AAPL", price: 190, added_at: "2026-01-15T14:00:00Z" }];
  const market = applyPrices(applyPrices(emptyMarket, { AAPL: tick("AAPL", 100, 1) }), {
    AAPL: tick("AAPL", 110, 2),
  });
  const setup = (onAdd = vi.fn().mockResolvedValue(undefined)) => {
    const props = { onSelect: vi.fn(), onRemove: vi.fn().mockResolvedValue(undefined), onAdd };
    render(<Watchlist entries={entries} market={market} selected={null} {...props} />);
    return props;
  };

  it("shows price and change since page load, and selects on click", () => {
    const { onSelect } = setup();
    const row = screen.getByTestId("watchlist-row-AAPL");
    expect(within(row).getByTestId("price-AAPL").textContent).toBe("110.00");
    expect(row.textContent).toContain("+10.00%");
    fireEvent.click(row);
    expect(onSelect).toHaveBeenCalledWith("AAPL");
  });

  it("adds an uppercased ticker and removes without selecting", async () => {
    const { onAdd, onRemove, onSelect } = setup();
    const input = screen.getByTestId("watchlist-input") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "pypl" } });
    fireEvent.click(screen.getByTestId("watchlist-add"));
    expect(onAdd).toHaveBeenCalledWith("PYPL");
    await waitFor(() => expect(input.value).toBe(""));

    fireEvent.click(screen.getByTestId("watchlist-remove-AAPL"));
    expect(onRemove).toHaveBeenCalledWith("AAPL");
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("shows why adding failed", async () => {
    setup(vi.fn().mockRejectedValue(new Error("Not a valid ticker")));
    fireEvent.change(screen.getByTestId("watchlist-input"), { target: { value: "123" } });
    fireEvent.click(screen.getByTestId("watchlist-add"));
    expect((await screen.findByRole("alert")).textContent).toBe("Not a valid ticker");
  });
});

describe("portfolio views", () => {
  it("shows header figures and connection state", () => {
    render(<Header portfolio={portfolio} status="connected" chatOpen onOpenChat={() => {}} />);
    expect(screen.getByTestId("total-value").textContent).toBe("$10,000.00");
    expect(screen.getByTestId("cash-balance").textContent).toBe("$8,100.00");
    expect(screen.getByTestId("connection-status").getAttribute("data-state")).toBe("connected");
  });

  it("lists positions and draws a heatmap cell per position", () => {
    render(
      <>
        <PositionsTable positions={portfolio.positions} onSelect={() => {}} />
        <Heatmap positions={portfolio.positions} onSelect={() => {}} />
      </>,
    );
    expect(screen.getByTestId("position-quantity-AAPL").textContent).toBe("10");
    expect(screen.getByTestId("heatmap-cell-AAPL")).toBeTruthy();
  });

  it("colors profit and loss differently", () => {
    expect(pnlColor(3)).toContain("#1f9d63");
    expect(pnlColor(-3)).toContain("#d23f4f");
  });

  it("reports chart data", () => {
    render(
      <>
        <MainChart ticker="AAPL" market={emptyMarket} />
        <PnlChart
          snapshots={[
            { total_value: 1, recorded_at: "2026-01-15T14:30:00.100Z" },
            { total_value: 2, recorded_at: "2026-01-15T14:30:00.900Z" },
            { total_value: 3, recorded_at: "2026-01-15T14:30:30Z" },
          ]}
        />
      </>,
    );
    expect(screen.getByTestId("main-chart").getAttribute("data-ticker")).toBe("AAPL");
    expect(screen.getByTestId("pnl-chart").getAttribute("data-points")).toBe("2");
  });
});

describe("TradeBar", () => {
  it("validates, trades, and shows API errors", async () => {
    const onTrade = vi.fn().mockRejectedValue(new Error("Need $1,912.50, have $500.00"));
    render(<TradeBar selected="AAPL" currentPrice={() => 191.25} onTrade={onTrade} />);
    fireEvent.click(screen.getByTestId("trade-buy"));
    expect(screen.getByTestId("trade-error").textContent).toContain("quantity");
    expect(onTrade).not.toHaveBeenCalled();

    fireEvent.change(screen.getByTestId("trade-quantity"), { target: { value: "10" } });
    fireEvent.click(screen.getByTestId("trade-buy"));
    expect(onTrade).toHaveBeenCalledWith("AAPL", "buy", 10);
    await waitFor(() => expect(screen.getByTestId("trade-error").textContent).toContain("Need $1,912.50"));
  });
});

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

describe("ChatPanel", () => {
  const reply = {
    id: "a1",
    role: "assistant",
    content: "Placing the order.",
    created_at: "2026-01-15T14:32:00Z",
    actions: {
      watchlist_changes: [{ ticker: "PYPL", action: "add", status: "ok", error: null }],
      trades: [
        {
          ticker: "AAPL",
          side: "buy",
          quantity: 1000,
          status: "failed",
          price: null,
          error: { code: "insufficient_cash", message: "Need more cash" },
        },
      ],
    },
  };

  const send = (text: string) => {
    fireEvent.change(screen.getByTestId("chat-input"), { target: { value: text } });
    fireEvent.click(screen.getByTestId("chat-send"));
  };

  it("shows loading, the reply and each action result", async () => {
    let answer!: (r: Response) => void;
    vi.stubGlobal(
      "fetch",
      vi.fn((path: string) =>
        path.endsWith("history")
          ? Promise.resolve(json({ messages: [] }))
          : new Promise<Response>((resolve) => (answer = resolve)),
      ),
    );
    const onActions = vi.fn();
    render(<ChatPanel onActions={onActions} onCollapse={() => {}} />);
    send("Add PYPL and buy 1000 AAPL");
    expect(screen.getByTestId("chat-loading")).toBeTruthy();

    await act(async () => answer(json(reply)));
    expect(screen.queryByTestId("chat-loading")).toBeNull();
    expect(screen.getByTestId("chat-message-assistant").textContent).toContain("Placing the order.");
    expect(screen.getAllByTestId("chat-action").map((a) => a.getAttribute("data-status"))).toEqual(["ok", "failed"]);
    expect(onActions).toHaveBeenCalled();
  });

  it("restores history", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(json({ messages: [reply] })));
    render(<ChatPanel onActions={() => {}} onCollapse={() => {}} />);
    expect(await screen.findByTestId("chat-message-assistant")).toBeTruthy();
  });

  it("keeps the text when the request fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (path: string) =>
        path.endsWith("history")
          ? json({ messages: [] })
          : json({ error: { code: "llm_not_configured", message: "Chat is not configured" } }, 503),
      ),
    );
    render(<ChatPanel onActions={() => {}} onCollapse={() => {}} />);
    send("hello");
    expect((await screen.findByTestId("chat-error")).textContent).toBe("Chat is not configured");
    expect((screen.getByTestId("chat-input") as HTMLInputElement).value).toBe("hello");
    expect(screen.queryByTestId("chat-message-user")).toBeNull();
  });
});
