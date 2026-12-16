// Runs the suite without Docker: builds nothing, starts uvicorn on a free port with a
// fresh temporary database, runs Playwright and stops the server again.
// Needs frontend/out (cd ../frontend && npm run build).
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const backend = resolve(here, "../backend");
const staticDir = resolve(here, "../frontend/out");

if (!existsSync(join(staticDir, "index.html"))) {
  console.error(`No frontend build at ${staticDir}; run "npm run build" in frontend/ first.`);
  process.exit(1);
}

const port = await new Promise((done) => {
  const probe = createServer().listen(0, "127.0.0.1", () => {
    const { port } = probe.address();
    probe.close(() => done(port));
  });
});
const dataDir = mkdtempSync(join(tmpdir(), "finally-e2e-"));
const env = {
  ...process.env,
  DB_PATH: join(dataDir, "finally.db"),
  STATIC_DIR: staticDir,
  LLM_MOCK: "true",
  MASSIVE_API_KEY: "",
};

spawnSync("uv", ["sync", "--extra", "dev"], { cwd: backend, stdio: "inherit" });
const python = join(backend, ".venv", process.platform === "win32" ? "Scripts/python.exe" : "bin/python");
const server = spawn(
  python,
  ["-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", String(port), "--timeout-graceful-shutdown", "1"],
  { cwd: backend, env },
);
let log = "";
server.stdout.on("data", (d) => (log += d));
server.stderr.on("data", (d) => (log += d));

let status = 1;
try {
  const url = `http://127.0.0.1:${port}`;
  let healthy = false;
  for (let i = 0; i < 100 && !healthy && server.exitCode === null; i++) {
    healthy = await fetch(`${url}/api/health`).then((r) => r.ok, () => false);
    if (!healthy) await new Promise((r) => setTimeout(r, 300));
  }
  if (!healthy) throw new Error(`Server did not become healthy:\n${log}`);

  const cli = join(here, "node_modules/@playwright/test/cli.js");
  status = await new Promise((done) => {
    spawn(process.execPath, [cli, "test", ...process.argv.slice(2)], {
      cwd: here,
      env: { ...process.env, BASE_URL: url },
      stdio: "inherit",
    }).on("exit", done);
  });
} finally {
  server.kill();
  await new Promise((r) => (server.exitCode === null ? server.on("exit", r) : r()));
  writeFileSync(join(here, "server.log"), log);
  rmSync(dataDir, { recursive: true, force: true, maxRetries: 5 });
}
process.exit(status ?? 1);
