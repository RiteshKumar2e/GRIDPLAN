"""End-to-end API tests against a real (test) Turso/libSQL database."""
from __future__ import annotations

import logging
import re
from datetime import datetime, timedelta

import pytest
from sqlalchemy import inspect, text

from tests.conftest import requires_db

pytestmark = requires_db


def iso(dt: datetime) -> str:
    return dt.isoformat(timespec="minutes")


def test_database_connectivity_and_schema(test_engine, seeded):
    with test_engine.connect() as conn:
        assert conn.execute(text("SELECT 1")).scalar_one() == 1
        tables = set(inspect(conn).get_table_names())
    assert {"orders", "machines", "tariff_profiles", "tariff_rates", "schedules", "schedule_assignments",
            "optimization_runs", "scenarios", "maintenance_windows", "site_settings", "users", "auth_sessions",
            "password_reset_tokens"} <= tables


def test_health(client):
    r = client.get("/api/health")
    assert r.status_code == 200
    body = r.json()
    assert body["database"]["status"] == "ok" and body["database"]["schema"] == "ready"


def test_api_root_points_to_health_endpoint(client):
    response = client.get("/")

    assert response.status_code == 200
    assert response.json()["service"].endswith(" API")
    assert response.json()["health_check"] == "/api/health"


def test_authentication_and_single_use_password_reset(client, caplog):
    assert client.get("/api/auth/me").status_code == 200
    assert client.post("/api/auth/login", json={
        "email": "test-user@gridplan.example",
        "password": "wrong-password-2026",
        "remember": False,
    }).status_code == 401

    with caplog.at_level(logging.WARNING, logger="gridplan.mail"):
        response = client.post("/api/auth/forgot-password", json={"email": "test-user@gridplan.example"})
    assert response.status_code == 200
    assert "If an account exists" in response.json()["message"]
    token_match = re.search(r"/reset-password\?token=([A-Za-z0-9_-]+)", caplog.text)
    assert token_match is not None
    token = token_match.group(1)
    assert client.get("/api/auth/reset-password", params={"token": token}).json()["valid"] is True

    new_password = "New-Gridplan-Password-2026"
    response = client.post("/api/auth/reset-password", json={"token": token, "password": new_password})
    assert response.status_code == 200, response.text
    assert client.get("/api/auth/me").status_code == 401  # reset revokes existing sessions
    assert client.post("/api/auth/login", json={
        "email": "test-user@gridplan.example",
        "password": "Gridplan-Test-Password-2026",
        "remember": False,
    }).status_code == 401
    assert client.post("/api/auth/login", json={
        "email": "test-user@gridplan.example",
        "password": new_password,
        "remember": True,
    }).status_code == 200
    assert client.post("/api/auth/reset-password", json={"token": token, "password": new_password}).status_code == 410


def test_data_endpoints_require_a_session(client):
    assert client.post("/api/auth/logout").status_code == 200
    assert client.get("/api/orders").status_code == 401
    assert client.get("/api/health").status_code == 200


def test_order_crud_and_validation(client, seeded):
    h = seeded["horizon_start"]
    payload = {"code": "ORD-T1", "product_name": "Test part", "quantity": 50, "processing_minutes": 60,
               "machine_type": "press", "operation": "stamping", "priority": 2, "release_time": iso(h),
               "deadline": iso(h + timedelta(hours=10)), "power_kw": 40, "status": "pending", "predecessor_ids": []}
    r = client.post("/api/orders", json=payload)
    assert r.status_code == 201, r.text
    oid = r.json()["id"]
    assert client.post("/api/orders", json=payload).status_code == 409  # duplicate code
    bad = {**payload, "code": "ORD-T2", "deadline": iso(h - timedelta(hours=1))}
    r = client.post("/api/orders", json=bad)
    assert r.status_code == 422 and "deadline" in r.text
    r = client.put(f"/api/orders/{oid}", json={**payload, "quantity": 75, "predecessor_ids": [oid]})
    assert r.status_code == 422  # self dependency
    r = client.put(f"/api/orders/{oid}", json={**payload, "quantity": 75})
    assert r.status_code == 200 and r.json()["quantity"] == 75
    assert any(o["code"] == "ORD-T1" for o in client.get("/api/orders", params={"q": "test part"}).json())
    assert client.delete(f"/api/orders/{oid}").status_code == 204
    assert client.get(f"/api/orders/{oid}").status_code == 404


def test_dependency_cycle_rejected(client):
    orders = {o["code"]: o for o in client.get("/api/orders").json()}
    o1001 = orders["ORD-1001"]
    body = {k: o1001[k] for k in ("code", "product_name", "quantity", "processing_minutes", "machine_type",
                                  "operation", "required_machine_id", "priority", "release_time", "deadline",
                                  "power_kw", "status", "notes")}
    body["predecessor_ids"] = [orders["ORD-1009"]["id"]]  # 1009 already depends on 1001
    r = client.put(f"/api/orders/{o1001['id']}", json=body)
    assert r.status_code == 422 and "cycle" in r.text


def test_csv_export_import_roundtrip(client):
    csv_text = client.get("/api/orders/export").text
    assert csv_text.startswith("code,product_name")
    modified = csv_text.replace("Flange drilling", "Flange drilling (rev B)")
    r = client.post("/api/orders/import", files={"file": ("orders.csv", modified.encode(), "text/csv")})
    assert r.status_code == 200, r.text
    assert r.json()["updated"] == 14 and r.json()["errors"] == []
    assert any(o["product_name"] == "Flange drilling (rev B)" for o in client.get("/api/orders").json())
    bad = "code,product_name,quantity,processing_minutes,machine_type,release_time,deadline,power_kw\n" \
          "X-1,Bad,-5,60,press,2030-01-01T00:00,2030-01-01T05:00,10\n"
    r = client.post("/api/orders/import", files={"file": ("bad.csv", bad.encode(), "text/csv")})
    assert r.json()["created"] == 0 and r.json()["errors"][0]["line"] == 2


def test_machine_and_maintenance(client, seeded):
    h = seeded["horizon_start"]
    m = client.get("/api/machines").json()[0]
    w = m["maintenance_windows"]
    r = client.post(f"/api/machines/{m['id']}/maintenance",
                    json={"start_time": iso(h + timedelta(hours=40)), "end_time": iso(h + timedelta(hours=42))})
    assert r.status_code == 201
    r = client.post(f"/api/machines/{m['id']}/maintenance",
                    json={"start_time": iso(h + timedelta(hours=41)), "end_time": iso(h + timedelta(hours=43))})
    assert r.status_code == 409  # overlapping window
    assert len(client.get(f"/api/machines/{m['id']}").json()["maintenance_windows"]) == len(w) + 1
    r = client.post("/api/machines", json={"code": "MCH-09", "name": "Bad", "machine_type": "press",
                                           "capacity_per_hour": 0, "base_power_kw": 1})
    assert r.status_code == 422


def test_tariff_validation_and_activation(client):
    rates = [{"hour": h, "price_per_kwh": 5 + h * 0.1, "period": "normal"} for h in range(23)]
    r = client.post("/api/tariffs/validate", json={"name": "Broken", "valid_from": "2030-01-01",
                                                  "valid_to": "2030-12-31", "rates": rates})
    assert r.status_code == 422  # only 23 hours
    full = rates + [{"hour": 23, "price_per_kwh": 3.0, "period": "offpeak"}]
    r = client.post("/api/tariffs/validate", json={"name": "Ok", "valid_from": "2030-01-01", "valid_to": "2030-12-31",
                                                  "rates": full})
    assert r.json()["valid"] is True and any("peak" in w for w in r.json()["warnings"])
    active = next(t for t in client.get("/api/tariffs").json() if t["is_active"])
    assert client.delete(f"/api/tariffs/{active['id']}").status_code == 409
    other = next(t for t in client.get("/api/tariffs").json() if not t["is_active"])
    assert client.post(f"/api/tariffs/{other['id']}/activate").json()["is_active"] is True
    assert sum(t["is_active"] for t in client.get("/api/tariffs").json()) == 1


def _check_schedule_against_data(client, schedule):
    orders = {o["id"]: o for o in client.get("/api/orders").json()}
    machines = {m["id"]: m for m in client.get("/api/machines").json()}
    by_machine = {}
    for a in schedule["assignments"]:
        o, m = orders[a["order_id"]], machines[a["machine_id"]]
        assert m["machine_type"] == o["machine_type"]
        assert a["start_time"] >= o["release_time"] and a["end_time"] <= o["deadline"]
        for w in m["maintenance_windows"]:
            assert a["end_time"] <= w["start_time"] or a["start_time"] >= w["end_time"]
        hours = (datetime.fromisoformat(a["end_time"]) - datetime.fromisoformat(a["start_time"])).total_seconds() / 3600
        assert hours * m["capacity_per_hour"] >= o["quantity"] - 1e-6  # required quantity fits capacity
        by_machine.setdefault(a["machine_id"], []).append((a["start_time"], a["end_time"]))
    for spans in by_machine.values():
        spans.sort()
        for (s1, e1), (s2, e2) in zip(spans, spans[1:]):
            assert e1 <= s2


def test_optimization_run_produces_valid_cheaper_schedule(client):
    r = client.post("/api/optimization/run", json={})
    assert r.status_code == 200, r.text
    run = r.json()
    assert run["solver_status"] in ("optimal", "feasible")
    assert run["jobs_scheduled"] == run["jobs_total"] == 12
    assert run["objective_cost"] <= run["baseline_cost"]
    assert run["cost_reduction_pct"] == pytest.approx(
        (run["baseline_cost"] - run["objective_cost"]) / run["baseline_cost"] * 100, abs=0.01)
    sched = client.get(f"/api/schedules/{run['schedule_id']}").json()
    assert sched["is_active"] and sched["conflicts"] == []
    assert sched["kpis"]["peak_load_kw"] <= 420
    _check_schedule_against_data(client, sched)
    deps = {o["code"]: o for o in client.get("/api/orders").json()}
    a = {x["order_code"]: x for x in sched["assignments"]}
    assert a["ORD-1009"]["start_time"] >= a["ORD-1001"]["end_time"]  # dependency
    assert all(deps[c]["status"] == "scheduled" for c in a)
    assert client.get(f"/api/optimization/{run['id']}").json()["id"] == run["id"]


def test_infeasible_order_is_explained(client, seeded):
    h = seeded["horizon_start"]
    client.post("/api/orders", json={
        "code": "ORD-IMP", "product_name": "Impossible", "quantity": 10, "processing_minutes": 600,
        "machine_type": "cnc", "operation": "milling", "priority": 4, "release_time": iso(h + timedelta(hours=2)),
        "deadline": iso(h + timedelta(hours=4)), "power_kw": 20, "status": "pending", "predecessor_ids": []})
    run = client.post("/api/optimization/run", json={"activate": False}).json()
    unsched = {u["order_code"]: u for u in run["result"]["unscheduled"]}
    assert "ORD-IMP" in unsched and unsched["ORD-IMP"]["reasons"]
    strict = client.post("/api/optimization/run", json={"allow_partial": False, "activate": False}).json()
    assert strict["solver_status"] == "infeasible"
    assert strict["schedule_id"] is None and strict["result"]["diagnostics"]


def test_manual_move_validation(client):
    run = client.post("/api/optimization/run", json={}).json()
    sched = client.get(f"/api/schedules/{run['schedule_id']}").json()
    machines = {m["code"]: m for m in client.get("/api/machines").json()}
    cnc = next(a for a in sched["assignments"] if a["machine_code"] == "MCH-03")
    win = machines["MCH-03"]["maintenance_windows"][0]
    r = client.post(f"/api/schedules/{sched['id']}/assignments/{cnc['id']}/validate",
                    json={"machine_id": machines["MCH-03"]["id"], "start_time": win["start_time"]})
    assert r.json()["valid"] is False
    assert any(c["type"] == "maintenance" for c in r.json()["conflicts"])
    r = client.put(f"/api/schedules/{sched['id']}/assignments/{cnc['id']}",
                   json={"machine_id": machines["MCH-03"]["id"], "start_time": win["start_time"]})
    assert r.status_code == 422


def test_rescheduling_after_breakdown(client, seeded):
    h = seeded["horizon_start"]
    client.post("/api/optimization/run", json={})
    furnace = next(m for m in client.get("/api/machines").json() if m["code"] == "MCH-04")
    start, end = h + timedelta(hours=20), h + timedelta(hours=50)
    r = client.post("/api/rescheduling/run", json={
        "reason": "machine_unavailable", "freeze_until": iso(h + timedelta(hours=6)),
        "machine_unavailable": {"machine_id": furnace["id"], "start_time": iso(start), "end_time": iso(end)}})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["run"]["trigger"] == "reschedule" and body["new_schedule_id"]
    new = client.get(f"/api/schedules/{body['new_schedule_id']}").json()
    assert new["kind"] == "rescheduled" and new["parent_id"] == body["previous_schedule_id"]
    for a in new["assignments"]:
        if a["machine_id"] == furnace["id"]:
            assert a["end_time"] <= iso(start) + ":00" or a["start_time"] >= iso(end) + ":00"
    assert {c["change"] for c in body["changes"]} <= {"preserved", "unchanged", "moved", "reassigned", "new", "dropped"}
    assert body["summary"]


def test_scenario_does_not_modify_data(client):
    run = client.post("/api/optimization/run", json={}).json()
    before_orders = client.get("/api/orders").json()
    r = client.post("/api/scenarios", json={"name": "Peak +20%", "preset": "peak_up_20",
                                            "modifications": {"peak_price_change_pct": 20}})
    assert r.status_code == 201, r.text
    sc = r.json()
    assert sc["result"]["is_simulation"] is True
    ref, sim = sc["result"]["reference"]["kpis"], sc["result"]["simulated"]["kpis"]
    assert sim["total_cost"] >= ref["total_cost"] - 0.01  # prices only went up
    assert client.get("/api/orders").json() == before_orders
    assert client.get("/api/schedules/active").json()["id"] == run["schedule_id"]


def test_reports_and_dashboard(client):
    client.post("/api/optimization/run", json={})
    for t in ("schedule", "energy-cost", "optimization", "utilization", "deadline-compliance", "scenario-comparison"):
        r = client.get(f"/api/reports/{t}")
        assert r.status_code == 200, (t, r.text)
    csv_text = client.get("/api/reports/energy-cost", params={"format": "csv"}).text
    assert "DEMONSTRATION DATA" in csv_text.splitlines()[0]
    ov = client.get("/api/dashboard/overview").json()
    assert ov["orders"]["total"] == 14 and ov["active_schedule"]["conflicts"] == []
    assert ov["tariff"]["current_price"] > 0
    assert client.get("/api/reports/unknown").status_code == 422


@requires_db
def test_accounts_are_isolated(client, seeded):
    from fastapi.testclient import TestClient

    from app.main import create_app

    own_orders = client.get("/api/orders").json()
    assert own_orders, "the test account owns the sample plant"
    order_id = own_orders[0]["id"]
    machine_id = client.get("/api/machines").json()[0]["id"]

    with TestClient(create_app()) as other:
        r = other.post("/api/auth/register", json={
            "full_name": "Second Planner", "email": "second@gridplan.example", "company": "Other Works",
            "role": "operations_manager", "password": "Second-Account-Pass-2026", "accept_terms": True,
        })
        assert r.status_code == 201, r.text
        # A new account starts with an empty workspace and its own default settings.
        assert other.get("/api/orders").json() == []
        assert other.get("/api/machines").json() == []
        settings = other.get("/api/settings").json()
        assert settings["plant_name"] == "Other Works" and settings["is_demo_data"] is False
        # Another account's records are invisible by id, for reads and writes.
        assert other.get(f"/api/orders/{order_id}").status_code == 404
        assert other.delete(f"/api/orders/{order_id}").status_code == 404
        assert other.get(f"/api/machines/{machine_id}").status_code == 404
        # The same order code can be used independently in another workspace.
        code = own_orders[0]["code"]
        created = other.post("/api/machines", json={
            "code": "M-1", "name": "Press", "machine_type": own_orders[0]["machine_type"],
            "capacity_per_hour": 10, "base_power_kw": 5,
        })
        assert created.status_code == 201, created.text
        assert len(other.get("/api/machines").json()) == 1

    # The first account is unaffected.
    assert any(o["code"] == code for o in client.get("/api/orders").json())
    assert len(client.get("/api/machines").json()) == 5


def test_admin_sees_every_account_but_users_do_not(client, seeded, monkeypatch):
    from fastapi.testclient import TestClient
    from sqlalchemy.orm import Session

    from app.core.config import get_settings
    from app.core.security import hash_password
    from app.database.session import get_engine
    from app.main import create_app
    from app.services.admin_bootstrap import bootstrap_admin

    password = "Admin-Test-Password-2026"
    monkeypatch.setenv("ADMIN_EMAIL", "admin@gridplan.example")
    monkeypatch.setenv("ADMIN_PASSWORD_HASH", hash_password(password))
    monkeypatch.setenv("ADMIN_PASSWORD", password)  # a plain ADMIN_PASSWORD in .env would win otherwise
    get_settings.cache_clear()
    try:
        with Session(get_engine()) as db:
            bootstrap_admin(db, get_settings())
        with TestClient(create_app()) as admin:
            r = admin.post("/api/admin/auth/login", json={"email": "admin@gridplan.example", "password": password})
            assert r.status_code == 200, r.text
            # The administrator's own workspace is empty, yet the admin views span every account.
            assert admin.get("/api/orders").json() == []
            orders = admin.get("/api/admin/production-orders?page_size=100").json()
            assert orders["total"] == len(client.get("/api/orders").json()) > 0
            assert len(admin.get("/api/admin/machines").json()) == 5
            assert admin.get("/api/admin/dashboard").json()["total_orders"] == orders["total"]
        # A regular account still cannot reach the admin API.
        assert client.get("/api/admin/production-orders").status_code == 403
    finally:
        get_settings.cache_clear()


def test_demo_workspace_needs_no_signup_and_is_isolated(client, seeded):
    from fastapi.testclient import TestClient

    from app.main import create_app

    own = {o["id"] for o in client.get("/api/orders").json()}
    with TestClient(create_app()) as visitor:
        r = visitor.post("/api/auth/demo")
        assert r.status_code == 201, r.text
        assert r.json()["email"].endswith("@demo.gridplan.invalid")
        # Signed in straight away, with the sample plant already loaded.
        assert visitor.get("/api/auth/me").status_code == 200
        orders = visitor.get("/api/orders").json()
        assert orders and visitor.get("/api/machines").json()
        assert visitor.get("/api/settings").json()["is_demo_data"] is True
        # Its records belong to the demo account only.
        assert not ({o["id"] for o in orders} & own)
    assert {o["id"] for o in client.get("/api/orders").json()} == own
