"""The structured output the LLM must return (PLAN.md §9).

Every field is required: strict structured-output modes often reject optional ones.
"""

from typing import Literal

from pydantic import BaseModel, Field


class TradeRequest(BaseModel):
    ticker: str
    side: Literal["buy", "sell"]
    quantity: float = Field(allow_inf_nan=False)


class WatchlistChange(BaseModel):
    ticker: str
    action: Literal["add", "remove"]


class ChatReply(BaseModel):
    message: str
    trades: list[TradeRequest]
    watchlist_changes: list[WatchlistChange]
