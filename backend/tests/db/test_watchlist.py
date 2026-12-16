from app import db


class TestWatchlist:
    def test_add_new_goes_last(self):
        entry, created = db.add_watchlist("PYPL")
        assert created
        assert entry["ticker"] == "PYPL"
        assert db.get_watchlist()[-1] == entry

    def test_add_existing_changes_nothing(self):
        before = db.get_watchlist()
        entry, created = db.add_watchlist("AAPL")
        assert not created
        assert entry == before[0]
        assert db.get_watchlist() == before

    def test_remove(self):
        assert db.remove_watchlist("AAPL")
        assert not db.remove_watchlist("AAPL")
        assert "AAPL" not in [e["ticker"] for e in db.get_watchlist()]
