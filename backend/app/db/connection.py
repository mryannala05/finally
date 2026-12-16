"""SQLite connections, initialization and seed data."""

from __future__ import annotations

import os
import sqlite3
import uuid
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path

USER_ID = "default"
DEFAULT_CASH = 10000.0
DEFAULT_TICKERS = ["AAPL", "GOOGL", "MSFT", "AMZN", "TSLA", "NVDA", "META", "JPM", "V", "NFLX"]
SCHEMA_PATH = Path(__file__).with_name("schema.sql")


def db_path() -> Path:
    return Path(os.environ.get("DB_PATH") or "db/finally.db")


def timestamp(moment: datetime | None = None) -> str:
    """ISO 8601 UTC with 'Z'. Fixed width, so strings sort chronologically."""
    moment = moment or datetime.now(timezone.utc)
    return moment.isoformat(timespec="milliseconds").replace("+00:00", "Z")


def new_id() -> str:
    return str(uuid.uuid4())


@contextmanager
def connect(write: bool = False) -> Iterator[sqlite3.Connection]:
    """One connection per call. With write=True the block is a single transaction.

    BEGIN IMMEDIATE takes the write lock before anything is read, so two writers
    can never act on the same cash balance.
    """
    conn = sqlite3.connect(db_path(), timeout=30, isolation_level=None)
    conn.row_factory = sqlite3.Row
    try:
        if write:
            conn.execute("BEGIN IMMEDIATE")
        yield conn
        if write:
            conn.execute("COMMIT")
    finally:
        conn.close()  # closing rolls back an uncommitted transaction


def init_db() -> None:
    """Create the directory and tables, and seed a fresh database. Idempotent."""
    db_path().parent.mkdir(parents=True, exist_ok=True)
    with connect(write=True) as conn:
        for statement in SCHEMA_PATH.read_text(encoding="utf-8").split(";"):
            if statement.strip():
                conn.execute(statement)

        # The watchlist is seeded only with a new profile, so a user who empties
        # it does not get the defaults back after a restart.
        if conn.execute("SELECT 1 FROM users_profile WHERE id = ?", (USER_ID,)).fetchone():
            return
        now = timestamp()
        conn.execute(
            "INSERT INTO users_profile (id, cash_balance, created_at) VALUES (?, ?, ?)",
            (USER_ID, DEFAULT_CASH, now),
        )
        conn.executemany(
            "INSERT OR IGNORE INTO watchlist (id, user_id, ticker, added_at) VALUES (?, ?, ?, ?)",
            [(new_id(), USER_ID, ticker, now) for ticker in DEFAULT_TICKERS],
        )
