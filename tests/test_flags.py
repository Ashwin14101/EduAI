"""Tests for the env-var feature-flag module (backend/app/core/flags.py).

The original file targeted a FeatureFlag/FlagsConfig API that never existed in
flags.py, so it could not import. These tests exercise the real public API:
env-var parsing, the flag dictionary, the shortcut helpers and the dev-only
/flags endpoint. Env vars are patched per test so results do not depend on the
developer's shell.
"""

import asyncio

import pytest
from starlette.requests import Request

from backend.app.core import flags as flags_mod

ENV_VARS = (
    flags_mod.FLAG_COMMERCIAL_ENABLED,
    flags_mod.FLAG_ANALYTICS_ENABLED,
    flags_mod.FLAG_GAMIFICATION_ENABLED,
    flags_mod.FLAG_DEV_ENABLED,
    flags_mod.FLAG_HINGLISH_ENABLED,
)

EXPECTED_KEYS = {
    "commercial_enabled",
    "analytics_enabled",
    "gamification_enabled",
    "dev_enabled",
    "hinglish_enabled",
}


@pytest.fixture(autouse=True)
def _clean_env(monkeypatch: pytest.MonkeyPatch) -> None:
    for name in ENV_VARS:
        monkeypatch.delenv(name, raising=False)


def _request() -> Request:
    return Request({"type": "http", "method": "GET", "path": "/flags", "headers": []})


@pytest.mark.parametrize("raw", ["1", "true", "TRUE", "yes", "on"])
def test_truthy_values_enable_flag(monkeypatch: pytest.MonkeyPatch, raw: str) -> None:
    monkeypatch.setenv(flags_mod.FLAG_HINGLISH_ENABLED, raw)
    assert flags_mod.is_hinglish() is True


@pytest.mark.parametrize("raw", ["0", "false", "NO", "off"])
def test_falsy_values_disable_flag(monkeypatch: pytest.MonkeyPatch, raw: str) -> None:
    monkeypatch.setenv(flags_mod.FLAG_HINGLISH_ENABLED, raw)
    assert flags_mod.is_hinglish() is False


def test_unrecognised_value_falls_back_to_default(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv(flags_mod.FLAG_DEV_ENABLED, "maybe")
    assert flags_mod.is_dev() is flags_mod.DEFAULT_DEV_ENABLED


def test_get_all_flags_has_exact_keys_and_bool_values() -> None:
    all_flags = flags_mod.get_all_flags()
    assert set(all_flags) == EXPECTED_KEYS
    assert all(isinstance(v, bool) for v in all_flags.values())


def test_get_all_flags_reflects_env(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv(flags_mod.FLAG_COMMERCIAL_ENABLED, "1")
    monkeypatch.setenv(flags_mod.FLAG_ANALYTICS_ENABLED, "0")
    all_flags = flags_mod.get_all_flags()
    assert all_flags["commercial_enabled"] is True
    assert all_flags["analytics_enabled"] is False


def test_shortcut_helpers_match_env(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv(flags_mod.FLAG_COMMERCIAL_ENABLED, "1")
    monkeypatch.setenv(flags_mod.FLAG_DEV_ENABLED, "1")
    assert flags_mod.is_commercial() is True
    assert flags_mod.is_dev() is True


def test_flags_endpoint_hidden_when_dev_disabled(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv(flags_mod.FLAG_DEV_ENABLED, "0")
    response = asyncio.run(flags_mod.flags_endpoint(_request()))
    assert response.status_code == 404


def test_flags_endpoint_returns_flags_when_dev_enabled(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv(flags_mod.FLAG_DEV_ENABLED, "1")
    body = asyncio.run(flags_mod.flags_endpoint(_request()))
    assert set(body["flags"]) == EXPECTED_KEYS
    assert body["flags"]["dev_enabled"] is True


if __name__ == "__main__":
    pytest.main([__file__, "-v"])
