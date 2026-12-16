"""Application error shared by the db, service, API and LLM layers."""

from __future__ import annotations


class AppError(Exception):
    """An error with an API code. Rendered as {"error": {"code", "message"}} (PLAN.md §8)."""

    STATUS = {
        "invalid_request": 400,
        "invalid_ticker": 400,
        "invalid_quantity": 400,
        "not_in_watchlist": 404,
        "insufficient_cash": 409,
        "insufficient_shares": 409,
        "no_price": 409,
        "llm_error": 502,
        "llm_not_configured": 503,
    }

    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message

    @property
    def status(self) -> int:
        return self.STATUS.get(self.code, 500)

    def to_dict(self) -> dict:
        return {"code": self.code, "message": self.message}
