"""Portfolio endpoints."""

from fastapi import APIRouter, Request
from pydantic import BaseModel

from app import db

router = APIRouter(prefix="/api/portfolio", tags=["portfolio"])


class TradeRequest(BaseModel):
    ticker: str
    side: str
    quantity: float


@router.get("")
def get_portfolio(request: Request) -> dict:
    return request.app.state.trading.get_portfolio()


@router.post("/trade")
async def trade(body: TradeRequest, request: Request) -> dict:
    return await request.app.state.trading.execute_trade(body.ticker, body.side, body.quantity)


@router.get("/history")
def history() -> dict:
    return {"snapshots": db.get_snapshots()}
