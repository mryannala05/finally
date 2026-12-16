import sqlite3

from app import db


class TestInit:
    def test_creates_directory_and_seeds(self, database):
        assert database.exists()
        assert db.get_cash() == 10000.0
        assert db.get_positions() == []
        assert [e["ticker"] for e in db.get_watchlist()] == [
            "AAPL", "GOOGL", "MSFT", "AMZN", "TSLA", "NVDA", "META", "JPM", "V", "NFLX",
        ]
        assert db.get_watchlist()[0]["added_at"].endswith("Z")

    def test_is_idempotent_and_keeps_data(self):
        db.execute_trade("AAPL", "buy", 1, 100.0)
        db.init_db()
        assert db.get_cash() == 9900.0
        assert len(db.get_watchlist()) == 10

    def test_emptied_watchlist_is_not_reseeded(self):
        for entry in db.get_watchlist():
            db.remove_watchlist(entry["ticker"])
        db.init_db()
        assert db.get_watchlist() == []

    def test_recreates_missing_table(self, database):
        conn = sqlite3.connect(database)
        conn.execute("DROP TABLE trades")
        conn.commit()
        conn.close()
        db.init_db()
        db.execute_trade("AAPL", "buy", 1, 100.0)

    def test_empty_file_is_initialized(self, tmp_path, monkeypatch):
        path = tmp_path / "empty.db"
        path.touch()
        monkeypatch.setenv("DB_PATH", str(path))
        db.init_db()
        assert db.get_cash() == 10000.0

    def test_default_path_is_relative_to_working_directory(self, tmp_path, monkeypatch):
        monkeypatch.delenv("DB_PATH")
        monkeypatch.chdir(tmp_path)
        db.init_db()
        assert (tmp_path / "db" / "finally.db").exists()
