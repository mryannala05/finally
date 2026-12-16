"""Watchlist endpoints."""

from fastapi import APIRouter, Request
from pydantic import BaseModel

router = APIRouter(prefix="/api/watchlist", tags=["watchlist"])


class TickerRequest(BaseModel):
    ticker: str


@router.get("")
def get_watchlist(request: Request) -> dict:
    return {"watchlist": request.app.state.trading.get_watchlist()}


@router.post("")
async def add_ticker(body: TickerRequest, request: Request) -> dict:
    return await request.app.state.trading.add_ticker(body.ticker)


@router.delete("/{ticker}")
async def remove_ticker(ticker: str, request: Request) -> dict:
    return await request.app.state.trading.remove_ticker(ticker)
