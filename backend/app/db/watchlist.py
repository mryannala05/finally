"""Watched tickers."""

from __future__ import annotations

from .connection import USER_ID, connect, new_id, timestamp


def get_watchlist() -> list[dict]:
    with connect() as conn:
        rows = conn.execute(
            "SELECT ticker, added_at FROM watchlist WHERE user_id = ? ORDER BY rowid", (USER_ID,)
        ).fetchall()
    return [dict(row) for row in rows]


def add_watchlist(ticker: str) -> tuple[dict, bool]:
    """Add a ticker. Returns (entry, created); an existing entry is left unchanged."""
    with connect(write=True) as conn:
        row = conn.execute(
            "SELECT ticker, added_at FROM watchlist WHERE user_id = ? AND ticker = ?",
            (USER_ID, ticker),
        ).fetchone()
        if row:
            return dict(row), False
        entry = {"ticker": ticker, "added_at": timestamp()}
        conn.execute(
            "INSERT INTO watchlist (id, user_id, ticker, added_at) VALUES (?, ?, ?, ?)",
            (new_id(), USER_ID, ticker, entry["added_at"]),
        )
    return entry, True


def remove_watchlist(ticker: str) -> bool:
    with connect(write=True) as conn:
        cursor = conn.execute(
            "DELETE FROM watchlist WHERE user_id = ? AND ticker = ?", (USER_ID, ticker)
        )
        return cursor.rowcount > 0
