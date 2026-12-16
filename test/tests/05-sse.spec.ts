// The browser talks to the app through a small TCP proxy, so that the test can cut the
// established stream and bring the "server" back.
import { expect, test } from "@playwright/test";
import net from "node:net";

function createProxy(target: URL) {
  const sockets = new Set<net.Socket>();
  let port = 0;
  const server = net.createServer((client) => {
    const upstream = net.connect(Number(target.port || 80), target.hostname);
    for (const s of [client, upstream]) {
      sockets.add(s);
      s.on("error", () => {});
      s.on("close", () => {
        sockets.delete(s);
        client.destroy();
        upstream.destroy();
      });
    }
    client.pipe(upstream).pipe(client);
  });
  return {
    async start() {
      await new Promise<void>((done) => server.listen(port, "127.0.0.1", done));
      port = (server.address() as net.AddressInfo).port;
      return `http://127.0.0.1:${port}`;
    },
    async stop() {
      if (!server.listening) return;
      const closed = new Promise((done) => server.close(done));
      sockets.forEach((s) => s.destroy());
      await closed;
    },
  };
}

test("reconnects after the connection is lost", async ({ page, baseURL }) => {
  const proxy = createProxy(new URL(baseURL!));
  const url = await proxy.start();
  try {
    await page.goto(url);
    const status = page.getByTestId("connection-status");
    const price = page.getByTestId("price-AAPL");
    await expect(status).toHaveAttribute("data-state", "connected");
    await expect(price).toHaveText(/\d+\.\d{2}/);

    await proxy.stop();
    await expect(status).not.toHaveAttribute("data-state", "connected");

    await proxy.start();
    await expect(status).toHaveAttribute("data-state", "connected", { timeout: 20_000 });
    const after = await price.innerText();
    await expect.poll(() => price.innerText(), { timeout: 15_000 }).not.toBe(after);
  } finally {
    await proxy.stop();
  }
});

test("recovers when the stream is refused (EventSource CLOSED)", async ({ page }) => {
  let refuse = true;
  await page.route("**/api/stream/prices", (route) =>
    refuse ? route.fulfill({ status: 500, body: "down" }) : route.continue(),
  );
  await page.goto("/");
  const status = page.getByTestId("connection-status");
  await expect(status).toHaveAttribute("data-state", "disconnected");
  refuse = false;
  await expect(status).toHaveAttribute("data-state", "connected", { timeout: 20_000 });
  await expect(page.getByTestId("price-AAPL")).toHaveText(/\d+\.\d{2}/);
});
