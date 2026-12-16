# Team Contract

`PLAN.md` is the specification. This file says who owns what and how the parts connect.
To change an interface here, message its users first, then update this file.

## Ownership

Edit only your own files. To get a change in someone else's, message the owner.

| Teammate | Owns |
|---|---|
| `frontend` | `frontend/` |
| `backend-api` | `backend/app/main.py`, `app/services.py`, `app/routes/`, `app/market/` (PLAN §6 changes), `tests/api/`, `tests/market/` |
| `database` | `backend/app/db/`, `backend/tests/db/` |
| `llm` | `backend/app/llm/`, `backend/tests/llm/` |
| `integration-tester` | `test/` |
| `devops` | `Dockerfile`, `.dockerignore`, `docker-compose.yml`, `scripts/`, `.gitignore`, `.env.example`, `README.md` |
| lead | `backend/app/errors.py`, `planning/` |

`litellm`, `pydantic`, `python-dotenv` and (dev) `httpx` are already added. Ask the lead before
adding another backend dependency. Nobody commits to git.

## Errors

Raise `app.errors.AppError(code, message)` with a code from PLAN §8. `backend-api` renders it.

## `app.db` (owner: database)

Synchronous stdlib `sqlite3`, one connection per call. Path from `DB_PATH`, read at call time.
All functions are importable from `app.db`, act on user `"default"`, and return plain dicts.
Timestamps are ISO 8601 UTC with `Z`.

```python
init_db() -> None                        # create dir/tables, seed if empty; idempotent
get_cash() -> float
get_positions() -> list[dict]            # {ticker, quantity, avg_cost}
get_position(ticker) -> dict | None
get_portfolio_state() -> dict            # {cash_balance, positions}, read in one transaction
execute_trade(ticker, side, quantity, price) -> dict
    # applies PLAN §7 trade rules in one transaction; returns
    # {"trade": {...}, "cash_balance": float, "position": dict | None}
    # raises AppError invalid_quantity | insufficient_cash | insufficient_shares
get_watchlist() -> list[dict]            # {ticker, added_at}, in order added
add_watchlist(ticker) -> tuple[dict, bool]   # (entry, created)
remove_watchlist(ticker) -> bool
record_snapshot(total_value) -> None
get_snapshots(hours=24, max_points=500) -> list[dict]   # {total_value, recorded_at}
add_chat_message(role, content, actions=None) -> dict   # {id, role, content, actions, created_at}
get_chat_messages(limit=50) -> list[dict]               # most recent N, oldest first
```

`actions` is passed and returned as a Python object; JSON encoding is internal.

## `app.services.TradingService` (owner: backend-api)

The one path for trades and watchlist changes, used by REST routes and chat. One instance, at
`request.app.state.trading`. It validates tickers, looks up prices, calls `app.db`, keeps the
market source's tickers equal to watchlist ∪ positions, and records snapshots.

```python
TradingService(cache, source)
get_portfolio() -> dict                      # GET /api/portfolio shape
get_watchlist() -> list[dict]                # {ticker, price, added_at}
async execute_trade(ticker, side, quantity) -> dict   # POST /api/portfolio/trade response
async add_ticker(ticker) -> dict             # {ticker, price, added_at}
async remove_ticker(ticker) -> dict          # {ticker}; raises not_in_watchlist
```

## `app.llm` (owner: llm)

`from app.llm import create_chat_router` returns an `APIRouter` serving `POST /api/chat` and
`GET /api/chat/history`. `backend-api` includes it in `app/main.py`.

## App and runtime

- Entry point: `uvicorn app.main:app`, run from `backend/`.
- `app.main` loads the project-root `.env` if present, without overriding existing variables.
- Static files: `STATIC_DIR`, default `backend/static`; the app must start without it.
- Frontend build output: `frontend/out`. Docker copies it to `/app/static`.
- Container: workdir `/app`, database at `/app/db/finally.db`, port 8000.
- `next dev` should proxy `/api` to `localhost:8000` (development only).

## `data-testid` values (frontend provides, integration-tester uses)

| testid | Element |
|---|---|
| `connection-status` | header dot; `data-state` = `connected` / `reconnecting` / `disconnected` |
| `total-value`, `cash-balance` | header figures |
| `watchlist` | watchlist panel |
| `watchlist-row-{TICKER}` | row; click selects the ticker |
| `price-{TICKER}` | price in that row |
| `watchlist-input`, `watchlist-add`, `watchlist-remove-{TICKER}` | manage watchlist |
| `main-chart` | main chart; `data-ticker` = selected ticker |
| `trade-ticker`, `trade-quantity`, `trade-buy`, `trade-sell`, `trade-error` | trade bar |
| `position-row-{TICKER}` | positions table row |
| `position-quantity-{TICKER}` | quantity cell |
| `heatmap`, `heatmap-cell-{TICKER}` | treemap and its rectangles |
| `pnl-chart` | P&L chart; `data-points` = number of points |
| `chat-input`, `chat-send`, `chat-loading`, `chat-error` | chat panel |
| `chat-message-{user\|assistant}` | each message |
| `chat-action` | each inline action result; `data-status` = `ok` / `failed` |
