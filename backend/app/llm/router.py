"""Chat endpoints and auto-execution of the actions the LLM asks for."""

from fastapi import APIRouter, Request
from pydantic import BaseModel

from app import db
from app.errors import AppError

from .client import check_configured, get_reply
from .prompt import build_messages
from .schema import ChatReply

HISTORY_FOR_LLM = 20


class ChatRequest(BaseModel):
    message: str


async def execute_actions(trading, reply: ChatReply) -> dict:
    """Run watchlist changes, then trades. A failed action does not stop the others."""
    watchlist_changes = []
    for change in reply.watchlist_changes:
        result = {
            "ticker": change.ticker.strip().upper(),
            "action": change.action,
            "status": "ok",
            "error": None,
        }
        try:
            if change.action == "add":
                await trading.add_ticker(change.ticker)
            else:
                await trading.remove_ticker(change.ticker)
        except AppError as exc:
            result.update(status="failed", error=exc.to_dict())
        watchlist_changes.append(result)

    trades = []
    for order in reply.trades:
        result = {
            "ticker": order.ticker.strip().upper(),
            "side": order.side,
            "quantity": order.quantity,
            "status": "ok",
            "price": None,
            "error": None,
        }
        try:
            done = await trading.execute_trade(order.ticker, order.side, order.quantity)
            result.update(quantity=done["trade"]["quantity"], price=done["trade"]["price"])
        except AppError as exc:
            result.update(status="failed", error=exc.to_dict())
        trades.append(result)

    return {"watchlist_changes": watchlist_changes, "trades": trades}


def create_chat_router() -> APIRouter:
    router = APIRouter(prefix="/api/chat", tags=["chat"])

    @router.post("")
    async def chat(body: ChatRequest, request: Request) -> dict:
        user_message = body.message.strip()
        if not user_message:
            raise AppError("invalid_request", "Message must not be empty")
        check_configured()

        trading = request.app.state.trading
        messages = build_messages(
            trading.get_portfolio(),
            trading.get_watchlist(),
            db.get_chat_messages(limit=HISTORY_FOR_LLM),
            user_message,
        )
        reply = await get_reply(messages)  # raises before anything is run or stored
        actions = await execute_actions(trading, reply)
        db.add_chat_message("user", user_message)
        return db.add_chat_message("assistant", reply.message, actions)

    @router.get("/history")
    async def history() -> dict:
        return {"messages": db.get_chat_messages(limit=50)}

    return router
