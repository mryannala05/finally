import { expect, test } from "@playwright/test";
import { openApp, resetState, trade } from "./helpers";

test.beforeEach(async ({ request }) => resetState(request));

test("add and remove a ticker", async ({ page }) => {
  await openApp(page);
  await page.getByTestId("watchlist-input").fill("pypl");
  await page.getByTestId("watchlist-add").click();
  await expect(page.getByTestId("watchlist-row-PYPL")).toBeVisible();
  await expect(page.getByTestId("price-PYPL")).toHaveText(/\d+\.\d{2}/);

  await page.reload();
  await expect(page.getByTestId("watchlist-row-PYPL")).toBeVisible();

  await page.getByTestId("watchlist-remove-PYPL").click();
  await expect(page.getByTestId("watchlist-row-PYPL")).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId("watchlist-row-AAPL")).toBeVisible();
  await expect(page.getByTestId("watchlist-row-PYPL")).toHaveCount(0);
});

test("an invalid ticker is not added", async ({ page }) => {
  await openApp(page);
  await page.getByTestId("watchlist-input").fill("BRK.B");
  await page.getByTestId("watchlist-add").click();
  await expect(page.getByTestId("watchlist")).toContainText(/ticker|invalid/i);
  await expect(page.locator('[data-testid^="watchlist-row-"]')).toHaveCount(10);
});

test("a held ticker removed from the watchlist stays priced and can be sold", async ({ page }) => {
  await openApp(page);
  expect((await trade(page, "NFLX", 1, "buy")).status()).toBe(200);
  await page.getByTestId("watchlist-remove-NFLX").click();
  await expect(page.getByTestId("watchlist-row-NFLX")).toHaveCount(0);
  await expect(page.getByTestId("position-row-NFLX")).toBeVisible();
  await expect(page.getByTestId("position-row-NFLX")).not.toContainText("—");

  expect((await trade(page, "NFLX", 1, "sell")).status()).toBe(200);
  await expect(page.getByTestId("position-row-NFLX")).toHaveCount(0);
});
