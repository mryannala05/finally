import sqlite3
import threading
from concurrent.futures import ThreadPoolExecutor

import pytest

from app import db
from app.db import portfolio
from app.errors import AppError


def trade_count(path):
    conn = sqlite3.connect(path)
    count = conn.execute("SELECT COUNT(*) FROM trades").fetchone()[0]
    conn.close()
    return count


class TestBuy:
    def test_result_shape(self):
        result = db.execute_trade("AAPL", "buy", 10, 190.0)
        assert result["cash_balance"] == 8100.0
        assert result["position"] == {"ticker": "AAPL", "quantity": 10, "avg_cost": 190.0}
        trade = result["trade"]
        assert set(trade) == {"id", "ticker", "side", "quantity", "price", "executed_at"}
        assert (trade["side"], trade["quantity"], trade["price"]) == ("buy", 10, 190.0)
        assert trade["executed_at"].endswith("Z")
        assert db.get_position("AAPL") == result["position"]

    def test_weighted_average_cost(self):
        db.execute_trade("AAPL", "buy", 10, 100.0)
        result = db.execute_trade("AAPL", "buy", 5, 130.0)
        assert result["position"]["quantity"] == 15
        assert result["position"]["avg_cost"] == pytest.approx(110.0)

    def test_exactly_all_cash(self):
        assert db.execute_trade("AAPL", "buy", 100, 100.0)["cash_balance"] == 0.0

    def test_insufficient_cash(self, database):
        with pytest.raises(AppError) as error:
            db.execute_trade("AAPL", "buy", 1000, 191.25)
        assert error.value.code == "insufficient_cash"
        assert error.value.message == "Need $191,250.00, have $10,000.00"
        assert db.get_cash() == 10000.0
        assert db.get_positions() == []
        assert trade_count(database) == 0


class TestSell:
    def test_partial_sell_keeps_avg_cost(self):
        db.execute_trade("AAPL", "buy", 10, 100.0)
        result = db.execute_trade("AAPL", "sell", 4, 90.0)
        assert result["cash_balance"] == 9360.0
        assert result["position"] == {"ticker": "AAPL", "quantity": 6, "avg_cost": 100.0}

    def test_sell_all_deletes_position(self):
        db.execute_trade("AAPL", "buy", 10, 100.0)
        result = db.execute_trade("AAPL", "sell", 10, 110.0)
        assert result["position"] is None
        assert result["cash_balance"] == 10100.0
        assert db.get_position("AAPL") is None

    def test_fractions_sell_out_exactly(self):
        for quantity in (0.1, 0.2):
            db.execute_trade("AAPL", "buy", quantity, 100.0)
        assert db.execute_trade("AAPL", "sell", 0.3, 100.0)["position"] is None
        assert db.get_cash() == 10000.0

    @pytest.mark.parametrize("quantity", [10.0001, 11])
    def test_more_than_held(self, quantity, database):
        db.execute_trade("AAPL", "buy", 10, 100.0)
        with pytest.raises(AppError) as error:
            db.execute_trade("AAPL", "sell", quantity, 100.0)
        assert error.value.code == "insufficient_shares"
        assert db.get_cash() == 9000.0
        assert db.get_position("AAPL")["quantity"] == 10
        assert trade_count(database) == 1

    def test_not_held(self):
        with pytest.raises(AppError) as error:
            db.execute_trade("AAPL", "sell", 1, 100.0)
        assert error.value.code == "insufficient_shares"


class TestValidationAndRounding:
    @pytest.mark.parametrize("quantity", [0, -1, 0.00004, float("nan"), float("inf")])
    def test_invalid_quantity(self, quantity):
        with pytest.raises(AppError) as error:
            db.execute_trade("AAPL", "buy", quantity, 100.0)
        assert error.value.code == "invalid_quantity"

    @pytest.mark.parametrize("side", ["buy", "sell"])
    def test_value_rounding_to_zero_is_rejected(self, side, database):
        db.execute_trade("AAPL", "buy", 1, 100.0)
        with pytest.raises(AppError) as error:
            db.execute_trade("AAPL", side, 0.0001, 10.0)  # $0.001
        assert error.value.code == "invalid_quantity"
        assert db.get_cash() == 9900.0
        assert db.get_position("AAPL")["quantity"] == 1
        assert trade_count(database) == 1

    def test_one_cent_trade_is_allowed(self):
        assert db.execute_trade("AAPL", "buy", 0.001, 10.0)["cash_balance"] == 9999.99

    def test_invalid_side(self):
        with pytest.raises(AppError) as error:
            db.execute_trade("AAPL", "hold", 1, 100.0)
        assert error.value.code == "invalid_request"

    def test_quantity_rounded_to_4_decimals(self):
        result = db.execute_trade("AAPL", "buy", 1.234567, 100.0)
        assert result["trade"]["quantity"] == 1.2346
        assert result["position"]["quantity"] == 1.2346

    def test_value_and_cash_rounded_to_2_decimals(self):
        # 0.3333 * 191.27 = 63.750291
        assert db.execute_trade("AAPL", "buy", 0.3333, 191.27)["cash_balance"] == 9936.25
        assert db.get_cash() == 9936.25


class TestTransactions:
    @pytest.mark.parametrize("table", ["positions", "trades"])
    def test_failure_rolls_everything_back(self, table, database):
        conn = sqlite3.connect(database)
        conn.execute(
            f"CREATE TRIGGER boom BEFORE INSERT ON {table} "
            "BEGIN SELECT RAISE(ABORT, 'boom'); END"
        )
        conn.commit()
        conn.close()
        with pytest.raises(sqlite3.IntegrityError):
            db.execute_trade("AAPL", "buy", 1, 100.0)
        assert db.get_cash() == 10000.0
        assert db.get_positions() == []
        assert trade_count(database) == 0

    def test_concurrent_buys_cannot_overspend(self, database):
        def buy(_):
            try:
                db.execute_trade("AAPL", "buy", 10, 300.0)  # $3,000: only 3 fit
                return True
            except AppError as error:
                assert error.code == "insufficient_cash"
                return False

        with ThreadPoolExecutor(max_workers=8) as pool:
            results = list(pool.map(buy, range(16)))

        assert sum(results) == 3
        assert db.get_cash() == 1000.0
        assert db.get_position("AAPL")["quantity"] == 30
        assert trade_count(database) == 3

    def test_concurrent_sells_cannot_oversell(self):
        db.execute_trade("AAPL", "buy", 5, 100.0)

        def sell(_):
            try:
                db.execute_trade("AAPL", "sell", 5, 100.0)
                return True
            except AppError:
                return False

        with ThreadPoolExecutor(max_workers=8) as pool:
            assert sum(pool.map(sell, range(8))) == 1
        assert db.get_cash() == 10000.0


class TestPortfolioState:
    def test_matches_individual_reads(self):
        db.execute_trade("MSFT", "buy", 2, 100.0)
        db.execute_trade("AAPL", "buy", 1, 50.0)
        assert db.get_portfolio_state() == {
            "cash_balance": db.get_cash(),
            "positions": db.get_positions(),
        }

    def test_trade_cannot_land_between_the_two_reads(self, monkeypatch):
        read_cash = portfolio._read_cash
        writer = threading.Thread(target=db.execute_trade, args=("AAPL", "buy", 1, 100.0))

        def read_cash_then_trade(conn):
            cash = read_cash(conn)
            monkeypatch.setattr(portfolio, "_read_cash", read_cash)
            writer.start()
            writer.join(timeout=0.5)  # cannot commit while the read is open
            return cash

        monkeypatch.setattr(portfolio, "_read_cash", read_cash_then_trade)
        state = db.get_portfolio_state()
        writer.join()

        assert state == {"cash_balance": 10000.0, "positions": []}
        assert db.get_cash() == 9900.0
