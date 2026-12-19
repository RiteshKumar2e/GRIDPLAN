"""Tariff calculation and configuration validation (no database)."""
from __future__ import annotations

from datetime import date, datetime

import pytest

from app.algorithms.tariff_timeline import (
    HourlyRate,
    TariffCoverageError,
    TariffTable,
    build_slot_prices,
    energy_cost,
    validate_rates,
)
from app.core.config import ConfigurationError, Settings, validate_database_url


def table(pid, name, start, end, price_fn, period_fn=lambda h: "normal"):
    return TariffTable(pid, name, start, end, tuple(HourlyRate(h, price_fn(h), period_fn(h)) for h in range(24)))


def test_energy_cost_formula():
    # 100 kW for 3 half-hour slots priced 4, 6, 8 -> 100 * 0.5 * 18 = 900
    assert energy_cost(100, [4, 6, 8, 10], 0, 3, 0.5) == pytest.approx(900)


def test_slot_prices_follow_hourly_rates():
    t = table(1, "ToD", date(2030, 1, 1), date(2030, 12, 31), lambda h: float(h))
    prices, periods, notes = build_slot_prices(datetime(2030, 1, 1, 22), 30, 6, t)
    assert prices == [22, 22, 23, 23, 0, 0]
    assert notes == []


def test_validity_fallback_and_gap():
    a = table(1, "Jan", date(2030, 1, 1), date(2030, 1, 1), lambda h: 5.0)
    b = table(2, "Feb", date(2030, 1, 2), date(2030, 1, 2), lambda h: 9.0)
    prices, _, notes = build_slot_prices(datetime(2030, 1, 1, 23), 60, 2, a, [a, b])
    assert prices == [5.0, 9.0] and "used 'Feb'" in notes[0]
    with pytest.raises(TariffCoverageError):
        build_slot_prices(datetime(2030, 1, 1, 23), 60, 30, a, [a, b])


def test_rate_validation():
    rates = [HourlyRate(h, 5.0, "normal") for h in range(23)]
    errors, _ = validate_rates(rates)
    assert errors and "23" in errors[0]
    rates = [HourlyRate(h, 3.0 if h < 6 else 9.0 if h > 17 else 5.0,
                        "offpeak" if h < 6 else "peak" if h > 17 else "normal") for h in range(24)]
    errors, warnings = validate_rates(rates)
    assert errors == [] and warnings == []
    rates[20] = HourlyRate(20, 1.0, "peak")
    assert any("cheaper" in w for w in validate_rates(rates)[1])


@pytest.mark.parametrize("url", ["", "file:gridplan.db", ":memory:", "gridplan.sqlite", "postgres://x/y"])
def test_database_url_must_be_remote_libsql(url):
    with pytest.raises(ConfigurationError):
        validate_database_url(url)


@pytest.mark.parametrize("url", ["libsql://gridplan-acme.turso.io", "https://gridplan-acme.turso.io"])
def test_remote_database_urls_accepted(url):
    assert validate_database_url(url) == url


def test_production_cors_allows_deployed_site_and_local_frontend():
    settings = Settings(
        environment="production",
        frontend_url="https://gridplan-eight.vercel.app",
        additional_cors_origins="http://localhost:5173",
        turso_database_url="https://gridplan-backend.vercel.app",
    )

    assert settings.cors_origins == [
        "http://localhost:5173",
        "https://gridplan-eight.vercel.app",
    ]
