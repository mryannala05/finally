"""Massive (Polygon.io) API client for real market data."""

from __future__ import annotations

import asyncio
import logging
import math

from massive import RESTClient
from massive.exceptions import AuthError, BadResponse
from massive.rest.models import SnapshotMarketType

from .cache import PriceCache
from .interface import MarketDataSource

logger = logging.getLogger(__name__)


class MassiveDataSource(MarketDataSource):
    """MarketDataSource backed by the Massive (Polygon.io) REST API.

    Polls GET /v2/snapshot/locale/us/markets/stocks/tickers for all watched
    tickers in a single API call, then writes results to the PriceCache.

    The full market snapshot needs a paid plan; the free plan does not include it.
    Poll every 15s by default, down to 2s on higher tiers.
    """

    def __init__(
        self,
        api_key: str,
        price_cache: PriceCache,
        poll_interval: float = 15.0,
    ) -> None:
        self._api_key = api_key
        self._cache = price_cache
        self._interval = poll_interval
        self._tickers: list[str] = []
        self._task: asyncio.Task | None = None
        self._client: RESTClient | None = None

    async def start(
        self, tickers: list[str], start_prices: dict[str, float] | None = None
    ) -> None:
        self._client = RESTClient(api_key=self._api_key)
        self._tickers = list(tickers)

        self._task = asyncio.create_task(self._poll_loop(), name="massive-poller")
        logger.info(
            "Massive poller started: %d tickers, %.1fs interval",
            len(tickers),
            self._interval,
        )

    async def stop(self) -> None:
        if self._task and not self._task.done():
            self._task.cancel()
            try:
                await self._task
            except asyncio.CancelledError:
                pass
        self._task = None
        self._client = None
        logger.info("Massive poller stopped")

    async def add_ticker(self, ticker: str) -> None:
        ticker = ticker.upper().strip()
        if ticker not in self._tickers:
            self._tickers.append(ticker)
            logger.info("Massive: added ticker %s (will appear on next poll)", ticker)

    async def remove_ticker(self, ticker: str) -> None:
        ticker = ticker.upper().strip()
        self._tickers = [t for t in self._tickers if t != ticker]
        self._cache.remove(ticker)
        logger.info("Massive: removed ticker %s", ticker)

    def get_tickers(self) -> list[str]:
        return list(self._tickers)

    # --- Internal ---

    async def _poll_loop(self) -> None:
        """Poll immediately, then on interval. Runs in the background so startup never waits."""
        while True:
            await self._poll_once()
            await asyncio.sleep(self._interval)

    async def _poll_once(self) -> None:
        """Execute one poll cycle: fetch snapshots, update cache."""
        if not self._tickers or not self._client:
            return

        try:
            # The Massive RESTClient is synchronous — run in a thread to
            # avoid blocking the event loop.
            snapshots = await asyncio.to_thread(self._fetch_snapshots)
            processed = 0
            for snap in snapshots:
                price = self._extract_price(snap)
                if price is None:
                    logger.warning("Skipping snapshot for %s: no price", snap.ticker)
                    continue
                if snap.ticker not in self._tickers:  # removed while fetching
                    continue
                self._cache.update(
                    ticker=snap.ticker,
                    price=price,
                    timestamp=self._extract_timestamp(snap),
                )
                processed += 1
            logger.debug("Massive poll: updated %d/%d tickers", processed, len(self._tickers))

        except (AuthError, BadResponse) as e:
            message = str(e)
            if "NOT_AUTHORIZED" in message or "api key" in message.lower():
                logger.error(
                    "Massive rejected the API key or plan. Check MASSIVE_API_KEY; the snapshot "
                    "endpoint needs a paid plan. Unset the key to use the simulator. Response: %s",
                    message,
                )
            else:
                logger.error("Massive poll failed: %s", message)
        except Exception as e:
            logger.error("Massive poll failed: %s", e)
            # Don't re-raise — the loop will retry on the next interval.
            # Common failures: 429 (rate limit), network errors.

    @staticmethod
    def _extract_price(snap) -> float | None:
        """First available of: last trade, latest minute close, day close, previous day close.

        Only plans that include trades return last_trade, and day.close is 0 before the open.
        """
        for source, field in (
            ("last_trade", "price"),
            ("min", "close"),
            ("day", "close"),
            ("prev_day", "close"),
        ):
            price = getattr(getattr(snap, source, None), field, None)
            # round() because the cache stores cents: a sub-cent price would become 0
            if price is not None and math.isfinite(price) and round(price, 2) > 0:
                return price
        return None

    @staticmethod
    def _extract_timestamp(snap) -> float | None:
        """Unix seconds from the trade (or snapshot) nanosecond timestamp; None means now."""
        nanos = getattr(snap.last_trade, "sip_timestamp", None) or getattr(snap, "updated", None)
        return nanos / 1e9 if nanos else None

    def _fetch_snapshots(self) -> list:
        """Synchronous call to the Massive REST API. Runs in a thread."""
        return self._client.get_snapshot_all(
            market_type=SnapshotMarketType.STOCKS.value,  # the SDK puts it in the URL
            tickers=self._tickers,
        )
