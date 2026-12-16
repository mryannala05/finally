"""Simulator starting prices, Massive price fallback and error reporting (PLAN §6)."""

import logging
from unittest.mock import MagicMock, patch

import pytest
from massive import RESTClient
from massive.exceptions import BadResponse
from massive.rest.models import Agg, LastTrade, MinuteSnapshot, TickerSnapshot

from app.market.cache import PriceCache
from app.market.massive_client import MassiveDataSource
from app.market.simulator import SimulatorDataSource


async def test_simulator_uses_start_prices():
    cache = PriceCache()
    source = SimulatorDataSource(price_cache=cache, update_interval=60)
    await source.start(["AAPL", "ZZZZ", "MSFT"], {"AAPL": 123.45, "ZZZZ": 7.0, "GONE": 1.0})
    try:
        assert cache.get_price("AAPL") == 123.45
        assert cache.get_price("ZZZZ") == 7.0
        assert cache.get_price("MSFT") > 0
        assert "GONE" not in source.get_tickers()
    finally:
        await source.stop()


@pytest.mark.parametrize(
    "fields, expected",
    [
        ({"last_trade": LastTrade(price=4.0), "min": MinuteSnapshot(close=3.0)}, 4.0),
        ({"min": MinuteSnapshot(close=3.0), "day": Agg(close=2.0)}, 3.0),
        ({"day": Agg(close=2.0), "prev_day": Agg(close=1.0)}, 2.0),
        ({"day": Agg(close=0), "prev_day": Agg(close=1.0)}, 1.0),
        ({}, None),
    ],
)
def test_massive_price_fallback(fields, expected):
    assert MassiveDataSource._extract_price(TickerSnapshot(ticker="AAPL", **fields)) == expected


@pytest.mark.parametrize(
    "body",
    ['{"status":"NOT_AUTHORIZED"}', '{"status":"ERROR","error":"Unknown API Key"}'],
)
async def test_massive_reports_key_or_plan_errors(body, caplog):
    source = MassiveDataSource(api_key="bad", price_cache=PriceCache())
    source._tickers = ["AAPL"]
    source._client = MagicMock()
    with patch.object(source, "_fetch_snapshots", side_effect=BadResponse(body)):
        with caplog.at_level(logging.ERROR):
            await source._poll_once()
    assert "API key or plan" in caplog.text


def test_massive_requests_the_us_stocks_snapshot_path():
    """Goes through the real SDK method, which interpolates market_type into the path."""
    source = MassiveDataSource(api_key="test-key", price_cache=PriceCache())
    source._client = RESTClient(api_key="test-key")
    source._tickers = ["AAPL", "MSFT"]
    with patch.object(source._client, "_get", return_value=[]) as get:
        source._fetch_snapshots()
    assert get.call_args.kwargs["path"] == "/v2/snapshot/locale/us/markets/stocks/tickers"


@pytest.mark.parametrize("bad", [-1.0, 0, 0.001, float("nan"), float("inf"), float("-inf")])
def test_massive_ignores_unusable_prices(bad):
    fallback = TickerSnapshot(
        ticker="AAPL", last_trade=LastTrade(price=bad), min=MinuteSnapshot(close=3.0)
    )
    assert MassiveDataSource._extract_price(fallback) == 3.0
    only_bad = TickerSnapshot(ticker="AAPL", last_trade=LastTrade(price=bad))
    assert MassiveDataSource._extract_price(only_bad) is None
