import pytest

from app import db


@pytest.fixture(autouse=True)
def database(tmp_path, monkeypatch):
    """A fresh, seeded database for every test."""
    path = tmp_path / "data" / "finally.db"
    monkeypatch.setenv("DB_PATH", str(path))
    db.init_db()
    return path
