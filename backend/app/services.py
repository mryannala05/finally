"""TradingService: the one path for trades and watchlist changes, used by REST and chat."""

from __future__ import annotations

import logging
import math
import re

from app import db
from app.errors import AppError
from app.market import MarketDataSource, PriceCache

logger = logging.getLogger(__name__)

TICKER_PATTERN = re.compile(r"[A-Z]{1,5}")


def normalize_ticker(ticker: str) -> str:
    ticker = ticker.strip().upper()
    if not TICKER_PATTERN.fullmatch(ticker):
        raise AppError("invalid_ticker", f"Invalid ticker: {ticker!r}")
    return ticker


def tracked_tickers() -> list[str]:
    """Watchlist plus open positions: the set that must be priced."""
    tickers = [w["ticker"] for w in db.get_watchlist()]
    tickers += [p["ticker"] for p in db.get_positions()]
    return list(dict.fromkeys(tickers))


class TradingService:
    def __init__(self, cache: PriceCache, source: MarketDataSource) -> None:
        self._cache = cache
        self._source = source

    def get_portfolio(self) -> dict:
        state = db.get_portfolio_state()  # one transaction, so cash and positions agree
        cash = state["cash_balance"]
        positions = []
        total_value = cash
        total_pnl = 0.0
        for position in state["positions"]:
            quantity, avg_cost = position["quantity"], position["avg_cost"]
            current = self._cache.get_price(position["ticker"])
            price = avg_cost if current is None else current
            market_value = round(quantity * price, 2)
            pnl = round(quantity * (price - avg_cost), 2)
            total_value += market_value
            total_pnl += pnl
            positions.append(
                {
                    "ticker": position["ticker"],
                    "quantity": quantity,
                    "avg_cost": avg_cost,
                    "current_price": current,
                    "market_value": market_value,
                    "unrealized_pnl": pnl,
                    "unrealized_pnl_percent": round((price / avg_cost - 1) * 100, 2),
                }
            )
        return {
            "cash_balance": cash,
            "total_value": round(total_value, 2),
            "unrealized_pnl": round(total_pnl, 2),
            "positions": positions,
        }

    def get_watchlist(self) -> list[dict]:
        return [self._watchlist_entry(entry) for entry in db.get_watchlist()]

    def record_snapshot(self) -> None:
        """Record the portfolio value, unless a held ticker has no price."""
        portfolio = self.get_portfolio()
        if all(p["current_price"] is not None for p in portfolio["positions"]):
            db.record_snapshot(portfolio["total_value"])

    async def execute_trade(self, ticker: str, side: str, quantity: float) -> dict:
        ticker = normalize_ticker(ticker)
        side = side.strip().lower()
        if side not in ("buy", "sell"):
            raise AppError("invalid_request", 'side must be "buy" or "sell"')
        if not math.isfinite(quantity) or round(quantity, 4) <= 0:
            raise AppError("invalid_quantity", "Quantity must be greater than 0")
        price = self._cache.get_price(ticker)
        if price is None:
            raise AppError("no_price", f"No price for {ticker} yet")
        result = db.execute_trade(ticker, side, quantity, price)
        # The fill is committed: a failure from here on must not report the trade as failed,
        # or the caller would retry and fill it twice.
        try:
            await self._sync_source()
        except Exception:
            logger.exception("Ticker sync failed after trade %s", result["trade"]["id"])
        try:
            self.record_snapshot()
        except Exception:
            logger.exception("Snapshot failed after trade %s", result["trade"]["id"])
        return result

    async def add_ticker(self, ticker: str) -> dict:
        entry, _ = db.add_watchlist(normalize_ticker(ticker))
        await self._sync_source()
        return self._watchlist_entry(entry)

    async def remove_ticker(self, ticker: str) -> dict:
        ticker = normalize_ticker(ticker)
        if not db.remove_watchlist(ticker):
            raise AppError("not_in_watchlist", f"{ticker} is not in the watchlist")
        await self._sync_source()
        return {"ticker": ticker}

    def _watchlist_entry(self, entry: dict) -> dict:
        return {
            "ticker": entry["ticker"],
            "price": self._cache.get_price(entry["ticker"]),
            "added_at": entry["added_at"],
        }

    async def _sync_source(self) -> None:
        """Make the data source price exactly watchlist plus positions."""
        wanted = tracked_tickers()
        current = self._source.get_tickers()
        for ticker in wanted:
            if ticker not in current:
                await self._source.add_ticker(ticker)
        for ticker in current:
            if ticker not in wanted:
                await self._source.remove_ticker(ticker)
