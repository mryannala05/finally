import { defineConfig, devices } from "@playwright/test";

// BASE_URL is set by docker-compose.test.yml and by run-local.mjs.
export default defineConfig({
  testDir: "./tests",
  // One shared database per run: tests run in file order, one at a time.
  workers: 1,
  fullyParallel: false,
  retries: 0,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    ...devices["Desktop Chrome"],
    viewport: { width: 1440, height: 900 },
    baseURL: process.env.BASE_URL ?? "http://localhost:8000",
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
});
