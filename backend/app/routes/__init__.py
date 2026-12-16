"""REST routers for portfolio and watchlist."""

from .portfolio import router as portfolio_router
from .watchlist import router as watchlist_router

__all__ = ["portfolio_router", "watchlist_router"]
