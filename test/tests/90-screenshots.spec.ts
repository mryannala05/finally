// Screenshots of a populated UI for visual review, plus basic layout checks.
import { expect, test } from "@playwright/test";
import { openApp, resetState, sendChat, trade } from "./helpers";

for (const [name, width, height] of [
  ["wide", 1920, 1080],
  ["desktop", 1440, 900],
  ["laptop", 1280, 720],
  ["tablet", 1024, 768],
] as const) {
  test(`screenshot ${name}`, async ({ page, request }) => {
    await resetState(request);
    await page.setViewportSize({ width, height });
    await openApp(page);
    for (const [ticker, quantity] of [["AAPL", 8], ["NVDA", 3], ["TSLA", 2], ["JPM", 4], ["V", 1]] as const) {
      await trade(page, ticker, quantity, "buy");
    }
    await sendChat(page, "add PYPL");
    await sendChat(page, "buy 100000 MSFT");
    await page.waitForTimeout(8_000); // let the charts accumulate
    await page.screenshot({ path: `screenshots/${name}.png` });
    await page.screenshot({ path: `screenshots/${name}-full.png`, fullPage: true });

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow, "no horizontal page scroll").toBeLessThanOrEqual(0);
    for (const id of ["trade-buy", "chat-input", "connection-status"]) {
      await expect(page.getByTestId(id)).toBeVisible();
    }
  });
}

// Runs after the tests above, so there is a chat history long enough to scroll.
test("tablet: a new visit starts at the top of the page", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await openApp(page);
  await expect(page.getByTestId("chat-message-assistant").last()).toBeAttached();
  await page.waitForTimeout(1_000); // let any auto-scroll finish
  await page.screenshot({ path: "screenshots/tablet-new-visit.png" });
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});
