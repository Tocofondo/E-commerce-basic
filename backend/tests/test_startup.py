"""Chequeos de `create_app()` al arrancar en producción."""

import pytest

from app.core.config import INSECURE_DEFAULT_SECRET_KEY, settings
from app.main import create_app


@pytest.mark.parametrize("key", [INSECURE_DEFAULT_SECRET_KEY, "CAMBIAR", "", "x" * 31])
def test_production_rejects_insecure_secret_key(monkeypatch: pytest.MonkeyPatch, key: str) -> None:
    monkeypatch.setattr(settings, "ENVIRONMENT", "production")
    monkeypatch.setattr(settings, "SECRET_KEY", key)
    with pytest.raises(RuntimeError, match="SECRET_KEY"):
        create_app()


def test_production_accepts_strong_secret_key(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "ENVIRONMENT", "production")
    monkeypatch.setattr(settings, "SECRET_KEY", "x" * 32)
    assert create_app().docs_url is None


def test_local_allows_default_secret_key(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "ENVIRONMENT", "local")
    monkeypatch.setattr(settings, "SECRET_KEY", INSECURE_DEFAULT_SECRET_KEY)
    create_app()
