"""REST API: status codes, response shapes, errors and tracked tickers."""

import pytest
from fastapi.testclient import TestClient

from app import db
from app.main import create_app


def trade(client, ticker="AAPL", side="buy", quantity=1):
    return client.post(
        "/api/portfolio/trade", json={"ticker": ticker, "side": side, "quantity": quantity}
    )


def source(client):
    return client.app.state.trading._source


def test_health(client):
    assert client.get("/api/health").json() == {"status": "ok"}


def test_fresh_start(client):
    watchlist = client.get("/api/watchlist").json()["watchlist"]
    assert len(watchlist) == 10
    assert all(w["price"] > 0 and w["added_at"] for w in watchlist)
    assert client.get("/api/portfolio").json() == {
        "cash_balance": 10000.0,
        "total_value": 10000.0,
        "unrealized_pnl": 0.0,
        "positions": [],
    }


def test_buy_then_sell_out(client):
    bought = trade(client, " aapl ", "buy", 2).json()
    assert bought["trade"]["ticker"] == "AAPL"
    assert bought["position"]["quantity"] == 2
    assert bought["cash_balance"] < 10000
    portfolio = client.get("/api/portfolio").json()
    assert portfolio["positions"][0]["current_price"] > 0
    assert len(client.get("/api/portfolio/history").json()["snapshots"]) == 1

    assert trade(client, "AAPL", "sell", 2).json()["position"] is None
    assert client.get("/api/portfolio").json()["positions"] == []


@pytest.mark.parametrize(
    "payload, status, code",
    [
        ({"ticker": "AAPL", "side": "buy", "quantity": 100000}, 409, "insufficient_cash"),
        ({"ticker": "AAPL", "side": "sell", "quantity": 1}, 409, "insufficient_shares"),
        ({"ticker": "PYPL", "side": "buy", "quantity": 1}, 409, "no_price"),
        ({"ticker": "BRK.B", "side": "buy", "quantity": 1}, 400, "invalid_ticker"),
        ({"ticker": "AAPL", "side": "buy", "quantity": 0.00001}, 400, "invalid_quantity"),
        ({"ticker": "AAPL", "side": "buy", "quantity": "inf"}, 400, "invalid_quantity"),
        ({"ticker": "AAPL", "side": "hold", "quantity": 1}, 400, "invalid_request"),
        ({"ticker": "AAPL", "side": "buy"}, 400, "invalid_request"),
        ({"ticker": "AAPL", "side": "buy", "quantity": "lots"}, 400, "invalid_request"),
    ],
)
def test_trade_errors(client, payload, status, code):
    response = client.post("/api/portfolio/trade", json=payload)
    assert response.status_code == status
    assert response.json()["error"]["code"] == code
    assert response.json()["error"]["message"]


def test_malformed_body_and_unknown_path(client):
    response = client.post("/api/watchlist", content="not json")
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "invalid_request"
    response = client.get("/api/nope")
    assert response.status_code == 404
    assert "error" in response.json()


def test_watchlist_add_and_remove(client):
    added = client.post("/api/watchlist", json={"ticker": "pypl"}).json()
    assert added["ticker"] == "PYPL" and added["price"] > 0
    assert client.post("/api/watchlist", json={"ticker": "PYPL"}).json()["added_at"] == (
        added["added_at"]
    )
    assert "PYPL" in source(client).get_tickers()

    assert client.delete("/api/watchlist/PYPL").json() == {"ticker": "PYPL"}
    assert "PYPL" not in source(client).get_tickers()
    response = client.delete("/api/watchlist/PYPL")
    assert response.status_code == 404
    assert response.json()["error"]["code"] == "not_in_watchlist"


def test_held_ticker_stays_priced_until_sold(client):
    trade(client, "AAPL")
    client.delete("/api/watchlist/AAPL")
    assert "AAPL" in source(client).get_tickers()
    assert client.get("/api/portfolio").json()["positions"][0]["current_price"] > 0
    assert trade(client, "AAPL", "sell").status_code == 200
    assert "AAPL" not in source(client).get_tickers()


def test_no_price_counts_at_cost_and_skips_snapshot(client):
    trade(client, "AAPL", "buy", 2)
    service = client.app.state.trading
    service._source._task.cancel()  # stop the simulator from re-pricing it
    service._cache.remove("AAPL")
    portfolio = client.get("/api/portfolio").json()
    position = portfolio["positions"][0]
    assert position["current_price"] is None
    assert position["unrealized_pnl"] == 0
    assert portfolio["total_value"] == pytest.approx(10000, abs=0.01)
    count = len(db.get_snapshots())
    service.record_snapshot()
    assert len(db.get_snapshots()) == count


def test_restart_prices_positions_from_cost(client):
    cost = trade(client, "AAPL").json()["position"]["avg_cost"]
    db.execute_trade("MSFT", "buy", 1, 12.0)
    with TestClient(create_app()) as restarted:
        prices = {
            p["ticker"]: p["current_price"]
            for p in restarted.get("/api/portfolio").json()["positions"]
        }
    assert prices["MSFT"] == pytest.approx(12.0, rel=0.1)
    assert prices["AAPL"] == pytest.approx(cost, rel=0.1)


def test_static_files(tmp_path, monkeypatch, client):
    static = tmp_path / "static"
    static.mkdir()
    (static / "index.html").write_text("<h1>FinAlly</h1>")
    with TestClient(create_app()) as served:
        assert "FinAlly" in served.get("/").text
        assert served.get("/api/health").json() == {"status": "ok"}
        assert served.get("/api/nope").json()["error"]


@pytest.mark.parametrize("failing", ["_sync_source", "record_snapshot"])
def test_committed_trade_succeeds_when_follow_up_work_fails(client, monkeypatch, caplog, failing):
    def boom(*args):
        raise RuntimeError("follow-up failed")

    async def async_boom(*args):
        boom()

    replacement = async_boom if failing == "_sync_source" else boom
    monkeypatch.setattr(client.app.state.trading, failing, replacement)

    response = trade(client, "AAPL", "buy", 1)

    assert response.status_code == 200
    assert response.json()["position"]["quantity"] == 1
    assert db.get_position("AAPL")["quantity"] == 1
    assert "follow-up failed" in caplog.text


def test_portfolio_is_read_in_one_transaction(client, monkeypatch):
    """A fill between separate cash and position reads would double-count the money spent."""
    state = {
        "cash_balance": 9000.0,
        "positions": [{"ticker": "ZZZZ", "quantity": 10.0, "avg_cost": 100.0}],
    }
    monkeypatch.setattr(db, "get_portfolio_state", lambda: state, raising=False)

    portfolio = client.get("/api/portfolio").json()

    assert portfolio["cash_balance"] == 9000.0
    assert portfolio["total_value"] == 10000.0
