"""Chat tests: real app.db on a temp file, fake TradingService, no network."""

import asyncio
import json
from types import SimpleNamespace

import pytest
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from fastapi.testclient import TestClient

from app import db
from app.errors import AppError
from app.llm import client, create_chat_router


class FakeTrading:
    def __init__(self):
        self.calls = []

    def get_portfolio(self):
        return {"cash_balance": 10000.0, "total_value": 10000.0, "positions": []}

    def get_watchlist(self):
        return [{"ticker": "AAPL", "price": 190.0, "added_at": "2026-01-15T14:00:00Z"}]

    async def execute_trade(self, ticker, side, quantity):
        self.calls.append((side, ticker, quantity))
        if quantity > 100:
            raise AppError("insufficient_cash", "Not enough cash")
        return {"trade": {"quantity": quantity, "price": 190.0}}

    async def add_ticker(self, ticker):
        self.calls.append(("add", ticker))

    async def remove_ticker(self, ticker):
        self.calls.append(("remove", ticker))
        raise AppError("not_in_watchlist", f"{ticker} is not in the watchlist")


@pytest.fixture
def trading():
    return FakeTrading()


@pytest.fixture
def api(tmp_path, monkeypatch, trading):
    monkeypatch.setenv("DB_PATH", str(tmp_path / "test.db"))
    monkeypatch.setenv("LLM_MOCK", "true")
    db.init_db()
    app = FastAPI()
    app.include_router(create_chat_router())
    app.state.trading = trading

    @app.exception_handler(AppError)
    async def handle(request: Request, exc: AppError):
        return JSONResponse({"error": exc.to_dict()}, status_code=exc.status)

    return TestClient(app)


def send(api, message):
    return api.post("/api/chat", json={"message": message})


def fake_completion(monkeypatch, content, seen=None):
    async def fake(**kwargs):
        if seen is not None:
            seen.update(kwargs)
        message = SimpleNamespace(content=content)
        return SimpleNamespace(choices=[SimpleNamespace(message=message)])

    monkeypatch.setenv("LLM_MOCK", "false")
    monkeypatch.setenv("OPENROUTER_API_KEY", "test-key")
    monkeypatch.setattr(client, "acompletion", fake)


def test_mock_default(api, trading):
    body = send(api, "hello").json()
    assert body["content"] == "Mock: I am FinAlly, your trading assistant."
    assert body["role"] == "assistant"
    assert body["actions"] == {"watchlist_changes": [], "trades": []}
    assert trading.calls == []


@pytest.mark.parametrize(
    "message,call,reply",
    [
        ("Buy 10 aapl", ("buy", "AAPL", 10), "Mock: placing your order."),
        ("please SELL 1.5 TSLA", ("sell", "TSLA", 1.5), "Mock: placing your order."),
        ("add pypl", ("add", "PYPL"), "Mock: updating your watchlist."),
        ("Remove NFLX", ("remove", "NFLX"), "Mock: updating your watchlist."),
    ],
)
def test_mock_actions(api, trading, message, call, reply):
    body = send(api, message).json()
    assert body["content"] == reply
    assert trading.calls == [call]


def test_watchlist_runs_first_and_failures_do_not_stop_others(api, trading):
    response = send(api, "buy 1000 AAPL, buy 1 MSFT, remove V and add PYPL")
    assert response.status_code == 200
    actions = response.json()["actions"]
    assert [c[0] for c in trading.calls] == ["remove", "add", "buy", "buy"]
    assert [c["status"] for c in actions["watchlist_changes"]] == ["failed", "ok"]
    failed, ok = actions["trades"]
    assert failed["status"] == "failed"
    assert failed["price"] is None
    assert failed["error"]["code"] == "insufficient_cash"
    assert ok == {
        "ticker": "MSFT",
        "side": "buy",
        "quantity": 1,
        "status": "ok",
        "price": 190.0,
        "error": None,
    }


def test_history(api):
    send(api, "buy 1 AAPL")
    messages = api.get("/api/chat/history").json()["messages"]
    assert [m["role"] for m in messages] == ["user", "assistant"]
    assert messages[0]["actions"] is None
    assert messages[1]["actions"]["trades"][0]["status"] == "ok"


def test_real_path_sends_context_history_and_schema(api, trading, monkeypatch):
    send(api, "buy 1000 AAPL")
    seen = {}
    content = json.dumps(
        {
            "message": "Done",
            "trades": [{"ticker": "AAPL", "side": "buy", "quantity": 2}],
            "watchlist_changes": [],
        }
    )
    fake_completion(monkeypatch, content, seen)
    body = send(api, "go on").json()

    assert body["content"] == "Done"
    assert body["actions"]["trades"][0]["status"] == "ok"
    assert seen["model"] == "openrouter/openai/gpt-oss-120b"
    assert seen["extra_body"] == {"provider": {"order": ["cerebras"]}}
    assert seen["response_format"].__name__ == "ChatReply"
    messages = seen["messages"]
    assert [m["role"] for m in messages] == ["system", "user", "assistant", "user"]
    assert "10000.0" in messages[0]["content"]
    assert "insufficient_cash" in messages[2]["content"]
    assert messages[-1]["content"] == "go on"


def assert_nothing_happened(api, trading, response, status, code):
    assert response.status_code == status
    assert response.json()["error"]["code"] == code
    assert trading.calls == []
    assert api.get("/api/chat/history").json() == {"messages": []}


@pytest.mark.parametrize(
    "content",
    [
        "not json",
        None,
        '{"message": "hi"}',
        '{"message": "x", "trades": [{"ticker": "A", "side": "hold", "quantity": 1}],'
        ' "watchlist_changes": []}',
    ],
)
def test_malformed_response(api, trading, monkeypatch, content):
    fake_completion(monkeypatch, content)
    assert_nothing_happened(api, trading, send(api, "hi"), 502, "llm_error")


def test_provider_error(api, trading, monkeypatch):
    async def boom(**kwargs):
        raise RuntimeError("provider down")

    fake_completion(monkeypatch, "")
    monkeypatch.setattr(client, "acompletion", boom)
    assert_nothing_happened(api, trading, send(api, "buy 1 AAPL"), 502, "llm_error")


def test_timeout(api, trading, monkeypatch):
    async def slow(**kwargs):
        await asyncio.sleep(5)

    fake_completion(monkeypatch, "")
    monkeypatch.setattr(client, "acompletion", slow)
    monkeypatch.setattr(client, "TIMEOUT_SECONDS", 0.05)
    assert_nothing_happened(api, trading, send(api, "hi"), 502, "llm_error")


def test_not_configured(api, trading, monkeypatch):
    monkeypatch.setenv("LLM_MOCK", "false")
    monkeypatch.delenv("OPENROUTER_API_KEY", raising=False)
    assert_nothing_happened(api, trading, send(api, "buy 1 AAPL"), 503, "llm_not_configured")


def test_empty_message(api, trading):
    assert_nothing_happened(api, trading, send(api, "   "), 400, "invalid_request")


@pytest.mark.parametrize(
    "message",
    ["buy 1 BRK.B", "sell 2 BRK-B", "buy 1 BRK/B", "buy 1 TOOLONG", "add BRK.B", "remove TOOLONG"],
)
def test_mock_never_truncates_a_symbol(api, trading, message):
    body = send(api, message).json()
    assert body["content"] == "Mock: I am FinAlly, your trading assistant."
    assert trading.calls == []


def test_mock_ticker_before_punctuation(api, trading):
    send(api, "Please add PYPL, then buy 1 AAPL.")
    assert trading.calls == [("add", "PYPL"), ("buy", "AAPL", 1)]
