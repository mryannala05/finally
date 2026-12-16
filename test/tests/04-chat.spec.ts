import { expect, test } from "@playwright/test";
import { money, openApp, resetState, sendChat } from "./helpers";

test.beforeEach(async ({ request }) => resetState(request));

const lastReply = "chat-message-assistant";

test("send a message and receive a response", async ({ page }) => {
  await openApp(page);
  expect((await sendChat(page, "hello there")).status()).toBe(200);
  await expect(page.getByTestId("chat-message-user").last()).toContainText("hello there");
  await expect(page.getByTestId(lastReply).last()).toContainText("Mock: I am FinAlly");
  await expect(page.getByTestId("chat-loading")).toHaveCount(0);
  await expect(page.getByTestId("chat-input")).toHaveValue("");
});

test("a trade asked in chat is executed and shown inline", async ({ page }) => {
  await openApp(page);
  const before = await money(page.getByTestId("cash-balance"));
  expect((await sendChat(page, "buy 2 AAPL")).status()).toBe(200);
  await expect(page.getByTestId(lastReply).last()).toContainText("Mock: placing your order.");
  const action = page.getByTestId("chat-action").last();
  await expect(action).toHaveAttribute("data-status", "ok");
  await expect(action).toContainText("AAPL");
  await expect(page.getByTestId("position-row-AAPL")).toBeVisible();
  await expect.poll(() => money(page.getByTestId("cash-balance"))).toBeLessThan(before);

  expect((await sendChat(page, "sell 2 AAPL")).status()).toBe(200);
  await expect(page.getByTestId("position-row-AAPL")).toHaveCount(0);
});

test("a failed trade shows its error", async ({ page }) => {
  await openApp(page);
  expect((await sendChat(page, "buy 100000 AAPL")).status()).toBe(200);
  const action = page.getByTestId("chat-action").last();
  await expect(action).toHaveAttribute("data-status", "failed");
  await expect(action).toContainText(/need|cash|insufficient/i);
  await expect(page.getByTestId("position-row-AAPL")).toHaveCount(0);
});

test("the watchlist is managed through chat", async ({ page }) => {
  await openApp(page);
  expect((await sendChat(page, "add PYPL")).status()).toBe(200);
  await expect(page.getByTestId("watchlist-row-PYPL")).toBeVisible();
  await expect(page.getByTestId("chat-action").last()).toHaveAttribute("data-status", "ok");

  expect((await sendChat(page, "remove PYPL")).status()).toBe(200);
  await expect(page.getByTestId("watchlist-row-PYPL")).toHaveCount(0);
});

test("history is restored after a reload", async ({ page }) => {
  await openApp(page);
  expect((await sendChat(page, "buy 1 META")).status()).toBe(200);
  await expect(page.getByTestId("chat-action").last()).toContainText("META");
  await page.reload();
  await expect(page.getByTestId("chat-message-user").last()).toContainText("buy 1 META");
  await expect(page.getByTestId(lastReply).last()).toContainText("Mock: placing your order.");
  await expect(page.getByTestId("chat-action").last()).toContainText("META");
});

test("loading indicator while waiting, and the text is kept when the LLM fails", async ({ page }) => {
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/api/chat", async (route) => {
    await held;
    await route.fulfill({
      status: 502,
      json: { error: { code: "llm_error", message: "The model timed out" } },
    });
  });
  await openApp(page);
  const response = sendChat(page, "analyse my portfolio");
  await expect(page.getByTestId("chat-loading")).toBeVisible();
  release();
  await response;
  await expect(page.getByTestId("chat-error")).toContainText("The model timed out");
  await expect(page.getByTestId("chat-loading")).toHaveCount(0);
  await expect(page.getByTestId("chat-input")).toHaveValue("analyse my portfolio");
});
