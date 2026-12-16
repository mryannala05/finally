"""Cash, positions and trade execution (PLAN.md §7 trade rules)."""

from __future__ import annotations

import math
import sqlite3

from app.errors import AppError

from .connection import USER_ID, connect, new_id, timestamp

# Smaller than the smallest tradable quantity (0.0001): absorbs float error only.
TOLERANCE = 1e-6


def _read_cash(conn: sqlite3.Connection) -> float:
    row = conn.execute("SELECT cash_balance FROM users_profile WHERE id = ?", (USER_ID,)).fetchone()
    return row["cash_balance"]


def _read_position(conn: sqlite3.Connection, ticker: str) -> dict | None:
    row = conn.execute(
        "SELECT ticker, quantity, avg_cost FROM positions WHERE user_id = ? AND ticker = ?",
        (USER_ID, ticker),
    ).fetchone()
    return dict(row) if row else None


def _read_positions(conn: sqlite3.Connection) -> list[dict]:
    rows = conn.execute(
        "SELECT ticker, quantity, avg_cost FROM positions WHERE user_id = ? ORDER BY ticker",
        (USER_ID,),
    ).fetchall()
    return [dict(row) for row in rows]


def get_cash() -> float:
    with connect() as conn:
        return _read_cash(conn)


def get_positions() -> list[dict]:
    with connect() as conn:
        return _read_positions(conn)


def get_portfolio_state() -> dict:
    """Cash and positions from one read transaction, so no trade can fall between them."""
    with connect() as conn:
        conn.execute("BEGIN")  # closing the connection ends it
        return {"cash_balance": _read_cash(conn), "positions": _read_positions(conn)}


def get_position(ticker: str) -> dict | None:
    with connect() as conn:
        return _read_position(conn, ticker)


def execute_trade(ticker: str, side: str, quantity: float, price: float) -> dict:
    """Fill a market order at `price`, updating cash, position and trade log together."""
    if side not in ("buy", "sell"):
        raise AppError("invalid_request", "Side must be 'buy' or 'sell'")
    if not math.isfinite(quantity) or round(quantity, 4) <= 0:
        raise AppError("invalid_quantity", "Quantity must be greater than 0")
    quantity = round(quantity, 4)
    value = round(quantity * price, 2)
    if value <= 0:
        raise AppError("invalid_quantity", "Trade value must be at least $0.01")

    with connect(write=True) as conn:
        cash = _read_cash(conn)
        position = _read_position(conn, ticker)
        held = position["quantity"] if position else 0.0
        avg_cost = position["avg_cost"] if position else 0.0

        if side == "buy":
            if value > cash + TOLERANCE:
                raise AppError("insufficient_cash", f"Need ${value:,.2f}, have ${cash:,.2f}")
            cash = round(cash - value, 2)
            new_quantity = round(held + quantity, 4)
            avg_cost = (held * avg_cost + quantity * price) / new_quantity
        else:
            if quantity > held + TOLERANCE:
                raise AppError(
                    "insufficient_shares", f"Need {quantity:g} {ticker}, have {held:g}"
                )
            cash = round(cash + value, 2)
            new_quantity = round(held - quantity, 4)

        now = timestamp()
        conn.execute("UPDATE users_profile SET cash_balance = ? WHERE id = ?", (cash, USER_ID))

        if new_quantity <= TOLERANCE:
            conn.execute(
                "DELETE FROM positions WHERE user_id = ? AND ticker = ?", (USER_ID, ticker)
            )
            new_position = None
        else:
            conn.execute(
                "INSERT INTO positions (id, user_id, ticker, quantity, avg_cost, updated_at) "
                "VALUES (?, ?, ?, ?, ?, ?) "
                "ON CONFLICT (user_id, ticker) DO UPDATE SET "
                "quantity = excluded.quantity, avg_cost = excluded.avg_cost, "
                "updated_at = excluded.updated_at",
                (new_id(), USER_ID, ticker, new_quantity, avg_cost, now),
            )
            new_position = {"ticker": ticker, "quantity": new_quantity, "avg_cost": avg_cost}

        trade = {
            "id": new_id(),
            "ticker": ticker,
            "side": side,
            "quantity": quantity,
            "price": price,
            "executed_at": now,
        }
        conn.execute(
            "INSERT INTO trades (id, user_id, ticker, side, quantity, price, executed_at) "
            "VALUES (?, ?, ?, ?, ?, ?, ?)",
            (trade["id"], USER_ID, ticker, side, quantity, price, now),
        )

    return {"trade": trade, "cash_balance": cash, "position": new_position}
