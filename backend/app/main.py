"""FastAPI application: `uvicorn app.main:app`, run from backend/."""

from __future__ import annotations

import asyncio
import logging
import os
from contextlib import asynccontextmanager
from pathlib import Path

from dotenv import load_dotenv
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from starlette.exceptions import HTTPException

from app import db
from app.errors import AppError
from app.llm import create_chat_router
from app.market import PriceCache, create_market_data_source, create_stream_router
from app.routes import portfolio_router, watchlist_router
from app.services import TradingService, tracked_tickers

BACKEND_DIR = Path(__file__).resolve().parents[1]
SNAPSHOT_INTERVAL = 30.0

load_dotenv(BACKEND_DIR.parent / ".env")  # does not override existing variables
logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
logger = logging.getLogger(__name__)


async def _snapshot_loop(trading: TradingService) -> None:
    while True:
        await asyncio.sleep(SNAPSHOT_INTERVAL)
        try:
            trading.record_snapshot()
        except Exception:
            logger.exception("Portfolio snapshot failed")


def _error(status: int, code: str, message: str) -> JSONResponse:
    return JSONResponse({"error": {"code": code, "message": message}}, status_code=status)


async def _on_app_error(request: Request, exc: AppError) -> JSONResponse:
    return _error(exc.status, exc.code, exc.message)


async def _on_validation_error(request: Request, exc: RequestValidationError) -> JSONResponse:
    message = "; ".join(
        f"{'.'.join(str(part) for part in e['loc'][1:]) or 'body'}: {e['msg']}" for e in exc.errors()
    )
    return _error(400, "invalid_request", message)


async def _on_http_error(request: Request, exc: HTTPException) -> JSONResponse:
    return _error(exc.status_code, "invalid_request", str(exc.detail))


def create_app() -> FastAPI:
    cache = PriceCache()

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        db.init_db()
        source = create_market_data_source(cache)
        # Held tickers restart from their cost, so a restart causes no artificial P&L jump
        start_prices = {p["ticker"]: p["avg_cost"] for p in db.get_positions()}
        await source.start(tracked_tickers(), start_prices)
        app.state.trading = TradingService(cache, source)
        snapshots = asyncio.create_task(_snapshot_loop(app.state.trading))
        try:
            yield
        finally:
            snapshots.cancel()
            await source.stop()

    app = FastAPI(title="FinAlly", lifespan=lifespan)
    app.add_exception_handler(AppError, _on_app_error)
    app.add_exception_handler(RequestValidationError, _on_validation_error)
    app.add_exception_handler(HTTPException, _on_http_error)

    app.include_router(portfolio_router)
    app.include_router(watchlist_router)
    app.include_router(create_chat_router())
    app.include_router(create_stream_router(cache))

    @app.get("/api/health")
    def health() -> dict:
        return {"status": "ok"}

    # Unknown API paths must not fall through to the static files
    @app.api_route("/api/{path:path}", methods=["GET", "POST", "PUT", "PATCH", "DELETE"])
    def unknown_api_path(path: str) -> None:
        raise HTTPException(404, "Not found")

    static_dir = Path(os.environ.get("STATIC_DIR") or BACKEND_DIR / "static")
    if static_dir.is_dir():
        app.mount("/", StaticFiles(directory=static_dir, html=True), name="static")

    return app


app = create_app()
