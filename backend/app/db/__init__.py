"""SQLite persistence for FinAlly. Synchronous; every function acts on user "default"."""

from .connection import init_db
from .history import add_chat_message, get_chat_messages, get_snapshots, record_snapshot
from .portfolio import (
    execute_trade,
    get_cash,
    get_portfolio_state,
    get_position,
    get_positions,
)
from .watchlist import add_watchlist, get_watchlist, remove_watchlist

__all__ = [
    "init_db",
    "get_cash",
    "get_positions",
    "get_position",
    "get_portfolio_state",
    "execute_trade",
    "get_watchlist",
    "add_watchlist",
    "remove_watchlist",
    "record_snapshot",
    "get_snapshots",
    "add_chat_message",
    "get_chat_messages",
]
