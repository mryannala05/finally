// Must run first: it asserts the state of a newly seeded database.
import { expect, test } from "@playwright/test";
import { DEFAULT_TICKERS, money, openApp } from "./helpers";

test("default watchlist, $10k cash and no positions", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));

  await openApp(page);
  for (const ticker of DEFAULT_TICKERS) {
    await expect(page.getByTestId(`watchlist-row-${ticker}`)).toBeVisible();
    await expect(page.getByTestId(`price-${ticker}`)).toHaveText(/\d+\.\d{2}/);
  }
  await expect(page.locator('[data-testid^="watchlist-row-"]')).toHaveCount(10);
  expect(await money(page.getByTestId("cash-balance"))).toBe(10000);
  expect(await money(page.getByTestId("total-value"))).toBe(10000);
  await expect(page.locator('[data-testid^="position-row-"]')).toHaveCount(0);
  await expect(page.locator('[data-testid^="heatmap-cell-"]')).toHaveCount(0);
  await expect(page.getByTestId("chat-input")).toBeVisible();
  expect(errors).toEqual([]);
});

test("prices stream and update", async ({ page }) => {
  await openApp(page);
  const snapshot = () =>
    Promise.all(DEFAULT_TICKERS.map((t) => page.getByTestId(`price-${t}`).innerText()));
  const first = await snapshot();
  await expect.poll(snapshot, { timeout: 10_000 }).not.toEqual(first);
});

test("sparklines fill in and clicking a ticker selects the main chart", async ({ page }) => {
  await openApp(page);
  await expect(page.getByTestId("watchlist-row-AAPL").locator("svg path").first()).toBeVisible();
  for (const ticker of ["MSFT", "TSLA"]) {
    await page.getByTestId(`watchlist-row-${ticker}`).click();
    await expect(page.getByTestId("main-chart")).toHaveAttribute("data-ticker", ticker);
    await expect(page.getByTestId("main-chart").locator("canvas").first()).toBeVisible();
  }
});

test("health endpoint and error shape", async ({ request }) => {
  const health = await request.get("/api/health");
  expect(await health.json()).toEqual({ status: "ok" });

  const bad = await request.post("/api/portfolio/trade", { data: { ticker: "AAPL" } });
  expect(bad.status()).toBe(400);
  expect((await bad.json()).error.code).toBe("invalid_request");
});
