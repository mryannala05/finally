"""Portfolio value snapshots and chat history."""

from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone

from .connection import USER_ID, connect, new_id, timestamp


def record_snapshot(total_value: float) -> None:
    with connect(write=True) as conn:
        conn.execute(
            "INSERT INTO portfolio_snapshots (id, user_id, total_value, recorded_at) "
            "VALUES (?, ?, ?, ?)",
            (new_id(), USER_ID, round(total_value, 2), timestamp()),
        )


def get_snapshots(hours: float = 24, max_points: int = 500) -> list[dict]:
    """Snapshots from the last `hours`, oldest first, evenly downsampled to `max_points`."""
    since = timestamp(datetime.now(timezone.utc) - timedelta(hours=hours))
    with connect() as conn:
        rows = conn.execute(
            "SELECT total_value, recorded_at FROM portfolio_snapshots "
            "WHERE user_id = ? AND recorded_at >= ? ORDER BY recorded_at, rowid",
            (USER_ID, since),
        ).fetchall()
    return [dict(row) for row in _downsample(rows, max_points)]


def _downsample(rows: list, max_points: int) -> list:
    """Pick evenly spaced rows, always keeping the newest (and the oldest if room)."""
    if len(rows) <= max_points:
        return rows
    if max_points <= 1:
        return rows[-1:] if max_points == 1 else []
    step = (len(rows) - 1) / (max_points - 1)
    return [rows[round(i * step)] for i in range(max_points)]


def add_chat_message(role: str, content: str, actions: dict | None = None) -> dict:
    message = {
        "id": new_id(),
        "role": role,
        "content": content,
        "actions": actions,
        "created_at": timestamp(),
    }
    with connect(write=True) as conn:
        conn.execute(
            "INSERT INTO chat_messages (id, user_id, role, content, actions, created_at) "
            "VALUES (?, ?, ?, ?, ?, ?)",
            (
                message["id"],
                USER_ID,
                role,
                content,
                None if actions is None else json.dumps(actions),
                message["created_at"],
            ),
        )
    return message


def get_chat_messages(limit: int = 50) -> list[dict]:
    """The most recent `limit` messages, oldest first."""
    with connect() as conn:
        rows = conn.execute(
            "SELECT id, role, content, actions, created_at FROM chat_messages "
            "WHERE user_id = ? ORDER BY rowid DESC LIMIT ?",
            (USER_ID, limit),
        ).fetchall()
    return [
        {**dict(row), "actions": None if row["actions"] is None else json.loads(row["actions"])}
        for row in reversed(rows)
    ]
