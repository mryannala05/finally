"""Gets a ChatReply from the LLM (LiteLLM -> OpenRouter -> Cerebras) or from the mock."""

import asyncio
import logging
import os
import re

from litellm import acompletion

from app.errors import AppError

from .schema import ChatReply, TradeRequest, WatchlistChange

logger = logging.getLogger(__name__)

MODEL = "openrouter/openai/gpt-oss-120b"
EXTRA_BODY = {"provider": {"order": ["cerebras"]}}
TIMEOUT_SECONDS = 30

# A whole symbol only: never cut BRK.B or BRK-B down to BRK, which is a different ticker.
_TICKER = r"([a-z]{1,5})(?!\w|[./-]\w)"
_TRADE = re.compile(rf"\b(buy|sell)\s+(\d+(?:\.\d+)?)\s+{_TICKER}", re.IGNORECASE)
_WATCHLIST = re.compile(rf"\b(add|remove)\s+{_TICKER}", re.IGNORECASE)


def is_mock() -> bool:
    return os.getenv("LLM_MOCK", "").strip().lower() == "true"


def mock_reply(user_message: str) -> ChatReply:
    trades = [
        TradeRequest(side=side.lower(), quantity=float(qty), ticker=ticker.upper())
        for side, qty, ticker in _TRADE.findall(user_message)
    ]
    changes = [
        WatchlistChange(action=action.lower(), ticker=ticker.upper())
        for action, ticker in _WATCHLIST.findall(user_message)
    ]
    if trades:
        message = "Mock: placing your order."
    elif changes:
        message = "Mock: updating your watchlist."
    else:
        message = "Mock: I am FinAlly, your trading assistant."
    return ChatReply(message=message, trades=trades, watchlist_changes=changes)


def check_configured() -> None:
    if not is_mock() and not os.getenv("OPENROUTER_API_KEY"):
        raise AppError("llm_not_configured", "Chat needs OPENROUTER_API_KEY to be set")


async def get_reply(messages: list) -> ChatReply:
    """Call the LLM with the given messages. The last one is the user's new message."""
    if is_mock():
        return mock_reply(messages[-1]["content"])
    try:
        response = await asyncio.wait_for(
            acompletion(
                model=MODEL,
                messages=messages,
                response_format=ChatReply,
                reasoning_effort="low",
                extra_body=EXTRA_BODY,
                timeout=TIMEOUT_SECONDS,
            ),
            TIMEOUT_SECONDS,
        )
        return ChatReply.model_validate_json(response.choices[0].message.content)
    except TimeoutError as exc:
        logger.warning("LLM call timed out")
        raise AppError("llm_error", "The assistant took too long to respond") from exc
    except Exception as exc:
        logger.exception("LLM call failed")
        raise AppError("llm_error", "The assistant could not produce a response") from exc
