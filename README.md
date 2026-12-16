# FinAlly — AI Trading Workstation

A trading terminal with live market data, a simulated portfolio and an AI assistant that can analyze positions and execute trades. Built by coding agents as the capstone of an agentic AI coding course.

See [planning/PLAN.md](planning/PLAN.md) for the full specification.

## Quick Start

Requires [Docker](https://docs.docker.com/get-docker/). Copy `.env.example` to `.env` and add your OpenRouter key (only chat needs it).

```bash
./scripts/start_mac.sh          # macOS / Linux
./scripts/stop_mac.sh
```

```powershell
.\scripts\start_windows.ps1     # Windows
.\scripts\stop_windows.ps1
```

The app opens at http://localhost:8000. The start scripts build the image on first run; pass `--build` (`-Build` on Windows) to rebuild after code changes, and `--no-open` (`-NoOpen`) to skip the browser. `docker compose up --build` also works.

The port is published on `127.0.0.1` only, because the app has no login. Data persists in the `finally-data` Docker volume; to reset it, stop the app and run `docker volume rm finally-data`.

## Stack

- **Frontend:** Next.js (static export), TypeScript, Tailwind CSS
- **Backend:** FastAPI (Python/uv), SQLite, SSE streaming
- **AI:** LiteLLM → OpenRouter (Cerebras)
- **Market data:** built-in simulator, or the Massive API
- **Deployment:** one Docker container

## Environment Variables

| Variable | Purpose |
|---|---|
| `OPENROUTER_API_KEY` | Needed for AI chat |
| `MASSIVE_API_KEY` | Real market data (paid plan); omit to use the simulator |
| `LLM_MOCK` | `true` for mock chat responses |
| `DB_PATH` | SQLite file location for local development (default `db/finally.db`) |

## Development

Requires [uv](https://docs.astral.sh/uv/) and Node 20+.

```bash
cd backend
uv sync --extra dev
uv run uvicorn app.main:app --reload   # API on :8000
uv run --extra dev pytest
```

```bash
cd frontend
npm install
npm run dev                            # proxies /api to :8000
```

End-to-end tests are in `test/`.

## Review Plugin (optional)

`independent-reviewer` runs a Codex review of all changes since the last commit each time Claude stops, and writes it to `planning/Rview.md`. It needs the `codex` CLI. In Claude Code:

```
/plugin marketplace add ./
/plugin install independent-reviewer@my-tools
```

**Warning:** the hook runs Codex with its sandbox off (`--sandbox danger-full-access`), so it has full access to your machine.

## License

See [LICENSE](LICENSE).
