import { expect, type APIRequestContext, type Locator, type Page } from "@playwright/test";

export const DEFAULT_TICKERS = ["AAPL", "GOOGL", "MSFT", "AMZN", "TSLA", "NVDA", "META", "JPM", "V", "NFLX"];

/** "$9,812.50" -> 9812.5 */
export async function money(locator: Locator): Promise<number> {
  const text = await locator.innerText();
  const match = text.replace(/,/g, "").match(/-?\d+(\.\d+)?/);
  return match ? Number(match[0]) : NaN;
}

/** Loads the app and waits until it is connected and prices have arrived. */
export async function openApp(page: Page) {
  await page.goto("/");
  await expect(page.getByTestId("connection-status")).toHaveAttribute("data-state", "connected");
  await expect(page.getByTestId("price-AAPL")).toHaveText(/\d+\.\d{2}/);
  await expect(page.getByTestId("cash-balance")).toHaveText(/\d/);
}

/** Sells every position and restores the default watchlist. Cash and history stay. */
export async function resetState(request: APIRequestContext) {
  const portfolio = await (await request.get("/api/portfolio")).json();
  for (const p of portfolio.positions) {
    const res = await request.post("/api/portfolio/trade", {
      data: { ticker: p.ticker, side: "sell", quantity: p.quantity },
    });
    expect(res.ok()).toBeTruthy();
  }
  const { watchlist } = await (await request.get("/api/watchlist")).json();
  const present: string[] = watchlist.map((w: { ticker: string }) => w.ticker);
  for (const ticker of present.filter((t) => !DEFAULT_TICKERS.includes(t))) {
    await request.delete(`/api/watchlist/${ticker}`);
  }
  for (const ticker of DEFAULT_TICKERS.filter((t) => !present.includes(t))) {
    await request.post("/api/watchlist", { data: { ticker } });
  }
}

export async function trade(page: Page, ticker: string, quantity: number | string, side: "buy" | "sell") {
  await page.getByTestId("trade-ticker").fill(ticker);
  await page.getByTestId("trade-quantity").fill(String(quantity));
  const response = page.waitForResponse(
    (r) => r.url().endsWith("/api/portfolio/trade") && r.request().method() === "POST",
  );
  await page.getByTestId(`trade-${side}`).click();
  return response;
}

export async function sendChat(page: Page, message: string) {
  await page.getByTestId("chat-input").fill(message);
  const response = page.waitForResponse(
    (r) => r.url().endsWith("/api/chat") && r.request().method() === "POST",
  );
  await page.getByTestId("chat-send").click();
  return response;
}
