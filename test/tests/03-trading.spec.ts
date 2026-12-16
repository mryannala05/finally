import { expect, test } from "@playwright/test";
import { money, openApp, resetState, trade } from "./helpers";

test.beforeEach(async ({ request }) => resetState(request));

test("buy shares: cash decreases and the position appears", async ({ page }) => {
  await openApp(page);
  const cash = page.getByTestId("cash-balance");
  const before = await money(cash);

  const response = await trade(page, "AAPL", 5, "buy");
  expect(response.status()).toBe(200);
  const body = await response.json();

  await expect.poll(() => money(cash)).toBeCloseTo(body.cash_balance, 2);
  expect(before - body.cash_balance).toBeCloseTo(5 * body.trade.price, 1);
  await expect(page.getByTestId("position-row-AAPL")).toBeVisible();
  expect(await money(page.getByTestId("position-quantity-AAPL"))).toBe(5);
  // Cash plus holdings stays close to what it was before the trade.
  await expect.poll(async () => Math.abs((await money(page.getByTestId("total-value"))) - before)).toBeLessThan(200);
});

test("sell shares: cash increases, position updates then disappears", async ({ page }) => {
  await openApp(page);
  const cash = page.getByTestId("cash-balance");
  expect((await trade(page, "MSFT", 4, "buy")).status()).toBe(200);
  await expect(page.getByTestId("position-row-MSFT")).toBeVisible();

  let before = (await (await page.request.get("/api/portfolio")).json()).cash_balance;
  expect((await trade(page, "MSFT", 1.5, "sell")).status()).toBe(200);
  await expect.poll(() => money(page.getByTestId("position-quantity-MSFT"))).toBe(2.5);
  await expect.poll(() => money(cash)).toBeGreaterThan(before);

  before = await money(cash);
  expect((await trade(page, "MSFT", 2.5, "sell")).status()).toBe(200);
  await expect(page.getByTestId("position-row-MSFT")).toHaveCount(0);
  await expect.poll(() => money(cash)).toBeGreaterThan(before);
});

for (const [name, ticker, quantity, side, status, message] of [
  ["insufficient cash", "AAPL", 100000, "buy", 409, /need|cash|insufficient/i],
  ["insufficient shares", "TSLA", 3, "sell", 409, /share|insufficient|have/i],
  ["a ticker without a price", "ZZZZ", 1, "buy", 409, /price/i],
] as const) {
  test(`rejected trade: ${name} is shown by the trade bar`, async ({ page }) => {
    await openApp(page);
    const before = await money(page.getByTestId("cash-balance"));
    expect((await trade(page, ticker, quantity, side)).status()).toBe(status);
    await expect(page.getByTestId("trade-error")).toContainText(message);
    expect(await money(page.getByTestId("cash-balance"))).toBe(before);
    await expect(page.locator('[data-testid^="position-row-"]')).toHaveCount(0);
  });
}

test("heatmap has a rectangle per position and the P&L chart has data", async ({ page }) => {
  await openApp(page);
  for (const ticker of ["AAPL", "NVDA", "JPM"]) {
    expect((await trade(page, ticker, 2, "buy")).status()).toBe(200);
  }
  await expect(page.locator('[data-testid^="heatmap-cell-"]')).toHaveCount(3);
  for (const ticker of ["AAPL", "NVDA", "JPM"]) {
    const box = await page.getByTestId(`heatmap-cell-${ticker}`).boundingBox();
    expect(box!.width * box!.height).toBeGreaterThan(100);
  }
  await expect(page.getByTestId("heatmap")).toBeVisible();
  await expect
    .poll(async () => Number(await page.getByTestId("pnl-chart").getAttribute("data-points")))
    .toBeGreaterThanOrEqual(2);
  await expect(page.getByTestId("pnl-chart").locator("canvas").first()).toBeVisible();
});

test("portfolio survives a reload", async ({ page }) => {
  await openApp(page);
  expect((await trade(page, "GOOGL", 3, "buy")).status()).toBe(200);
  await expect(page.getByTestId("position-row-GOOGL")).toBeVisible();
  const cash = await money(page.getByTestId("cash-balance"));
  await page.reload();
  await expect(page.getByTestId("position-row-GOOGL")).toBeVisible();
  await expect.poll(() => money(page.getByTestId("cash-balance"))).toBe(cash);
});
