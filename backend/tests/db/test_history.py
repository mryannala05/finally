import sqlite3
from datetime import datetime, timedelta, timezone

from app import db
from app.db.connection import timestamp


def insert_snapshots(path, ages_in_seconds):
    """Insert snapshots with total_value == age, to make ordering easy to check."""
    now = datetime.now(timezone.utc)
    conn = sqlite3.connect(path)
    conn.executemany(
        "INSERT INTO portfolio_snapshots (id, total_value, recorded_at) VALUES (?, ?, ?)",
        [(str(age), age, timestamp(now - timedelta(seconds=age))) for age in ages_in_seconds],
    )
    conn.commit()
    conn.close()


class TestSnapshots:
    def test_record_and_read(self):
        db.record_snapshot(10012.504)
        [snapshot] = db.get_snapshots()
        assert snapshot["total_value"] == 10012.5
        assert snapshot["recorded_at"].endswith("Z")

    def test_only_last_24_hours_oldest_first(self, database):
        insert_snapshots(database, [10, 25 * 3600, 3600])
        assert [s["total_value"] for s in db.get_snapshots()] == [3600, 10]

    def test_downsampled_to_500_keeping_ends(self, database):
        insert_snapshots(database, range(1, 2001))
        values = [s["total_value"] for s in db.get_snapshots()]
        assert len(values) == 500
        assert (values[0], values[-1]) == (2000, 1)
        assert values == sorted(values, reverse=True)

    def test_small_max_points(self, database):
        insert_snapshots(database, range(1, 11))
        assert [s["total_value"] for s in db.get_snapshots(max_points=1)] == [1]
        assert [s["total_value"] for s in db.get_snapshots(max_points=2)] == [10, 1]


class TestChat:
    def test_round_trip(self):
        actions = {"trades": [{"ticker": "AAPL", "status": "ok", "error": None}]}
        user = db.add_chat_message("user", "buy 1 AAPL")
        reply = db.add_chat_message("assistant", "Done", actions)
        assert set(user) == {"id", "role", "content", "actions", "created_at"}
        assert user["actions"] is None
        assert db.get_chat_messages() == [user, reply]

    def test_limit_returns_most_recent_oldest_first(self):
        for i in range(60):
            db.add_chat_message("user", str(i))
        assert [m["content"] for m in db.get_chat_messages()] == [str(i) for i in range(10, 60)]
        assert [m["content"] for m in db.get_chat_messages(limit=2)] == ["58", "59"]
