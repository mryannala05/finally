import pytest
from fastapi.testclient import TestClient

from app.main import create_app


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("DB_PATH", str(tmp_path / "finally.db"))
    monkeypatch.setenv("STATIC_DIR", str(tmp_path / "static"))
    monkeypatch.setenv("MASSIVE_API_KEY", "")
    monkeypatch.setenv("LLM_MOCK", "true")
    with TestClient(create_app()) as test_client:
        yield test_client
