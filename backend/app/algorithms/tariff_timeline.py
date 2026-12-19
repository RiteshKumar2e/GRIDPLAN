"""Tariff calculations: hourly rate tables → per-slot prices and energy costs."""
from __future__ import annotations

from dataclasses import dataclass
from datetime import date, datetime, timedelta

PERIODS = ("peak", "normal", "offpeak")


@dataclass(frozen=True)
class HourlyRate:
    hour: int
    price_per_kwh: float
    period: str


@dataclass(frozen=True)
class TariffTable:
    profile_id: int
    name: str
    valid_from: date
    valid_to: date
    rates: tuple[HourlyRate, ...]  # 24 entries indexed by hour

    def covers(self, day: date) -> bool:
        return self.valid_from <= day <= self.valid_to

    def rate_at(self, hour: int) -> HourlyRate:
        return self.rates[hour]


def validate_rates(rates: list[HourlyRate]) -> tuple[list[str], list[str]]:
    """Return (errors, warnings) for a 24-hour rate table."""
    errors: list[str] = []
    warnings: list[str] = []
    hours = sorted(r.hour for r in rates)
    if hours != list(range(24)):
        missing = sorted(set(range(24)) - set(hours))
        dupes = sorted({h for h in hours if hours.count(h) > 1})
        if missing:
            errors.append(f"Missing hourly prices for hour(s): {', '.join(map(str, missing))}")
        if dupes:
            errors.append(f"Duplicate prices for hour(s): {', '.join(map(str, dupes))}")
    for r in rates:
        if r.price_per_kwh < 0:
            errors.append(f"Hour {r.hour:02d}: price cannot be negative")
        if r.period not in PERIODS:
            errors.append(f"Hour {r.hour:02d}: unknown period '{r.period}'")
    if errors:
        return errors, warnings

    by_period: dict[str, list[float]] = {p: [] for p in PERIODS}
    for r in rates:
        by_period[r.period].append(r.price_per_kwh)
    if not by_period["peak"]:
        warnings.append("No peak hours are defined.")
    if not by_period["offpeak"]:
        warnings.append("No off-peak hours are defined.")
    if by_period["peak"] and by_period["normal"] and min(by_period["peak"]) < max(by_period["normal"]):
        warnings.append("Some peak hours are cheaper than some normal hours.")
    if by_period["offpeak"] and by_period["normal"] and max(by_period["offpeak"]) > min(by_period["normal"]):
        warnings.append("Some off-peak hours are more expensive than some normal hours.")
    return errors, warnings


class TariffCoverageError(ValueError):
    pass


def build_slot_prices(
    horizon_start: datetime,
    slot_minutes: int,
    horizon_slots: int,
    preferred: TariffTable,
    others: list[TariffTable] | None = None,
) -> tuple[list[float], list[str], list[str]]:
    """Resolve the tariff for every slot.

    For each calendar day the preferred (active/selected) profile is used when
    it is valid on that day; otherwise another profile whose validity period
    covers the day is used and a note is returned.  If no profile covers a day,
    ``TariffCoverageError`` is raised: the optimizer never invents prices.
    """
    others = [t for t in (others or []) if t.profile_id != preferred.profile_id]
    prices: list[float] = []
    periods: list[str] = []
    notes: list[str] = []
    resolved: dict[date, TariffTable] = {}
    for slot in range(horizon_slots):
        ts = horizon_start + timedelta(minutes=slot * slot_minutes)
        day = ts.date()
        table = resolved.get(day)
        if table is None:
            if preferred.covers(day):
                table = preferred
            else:
                table = next((t for t in others if t.covers(day)), None)
                if table is None:
                    raise TariffCoverageError(
                        f"No tariff profile is valid on {day.isoformat()}. "
                        f"'{preferred.name}' is valid {preferred.valid_from} – {preferred.valid_to}."
                    )
                notes.append(f"{day.isoformat()}: '{preferred.name}' not valid, used '{table.name}'.")
            resolved[day] = table
        rate = table.rate_at(ts.hour)
        prices.append(rate.price_per_kwh)
        periods.append(rate.period)
    return prices, periods, notes


def energy_cost(power_kw: float, slot_prices: list[float], start: int, end: int, slot_hours: float) -> float:
    """Σ_t P × E(t) × Δt over slots [start, end)."""
    return power_kw * slot_hours * sum(slot_prices[start:end])
