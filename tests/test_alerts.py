"""Tests der Warn-Logik (ohne Home Assistant)."""

import importlib.util
from datetime import datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

_spec = importlib.util.spec_from_file_location(
    "heizplan_alerts", Path(__file__).parents[1] / "custom_components/heizplan/alerts.py"
)
alerts = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(alerts)

TZ = ZoneInfo("Europe/Berlin")
S = {"quiet_start": "22:00", "quiet_end": "07:00", "alerts_off": []}


def at(h, m=0, day=10):
    return datetime(2026, 12, day, h, m, tzinfo=TZ)


def cond(kind, since, text="x"):
    return {"kind": kind, "since": since, "text": text}


def test_quiet_hours_over_midnight():
    assert alerts.in_quiet(at(23), S)
    assert alerts.in_quiet(at(3), S)
    assert not alerts.in_quiet(at(7), S)
    assert not alerts.in_quiet(at(21, 59), S)
    assert not alerts.in_quiet(at(3), {**S, "quiet_start": "07:00"})  # gleich = aus


def test_thresholds_and_disabled_kinds():
    now = at(12)
    conds = {
        "w": cond("window", now - timedelta(minutes=29)),
        "w2": cond("window", now - timedelta(minutes=30)),
        "b": cond("battery", now),
        "e": {**cond("error", now - timedelta(minutes=1)), "after": timedelta(minutes=5)},
    }
    assert set(alerts.active_problems(conds, S, now)) == {"w2", "b"}
    assert set(alerts.active_problems(conds, {**S, "alerts_off": ["battery"]}, now)) == {"w2"}


def test_battery_hysteresis():
    assert alerts.battery_low(10, False, 10)
    assert not alerts.battery_low(11, False, 10)
    assert alerts.battery_low(12, True, 10)
    assert not alerts.battery_low(15, True, 10)


def test_push_once_by_day_then_daily_reminder():
    mem = {"known": {}, "digest_day": "2026-12-10"}
    active = {"a": cond("battery", at(12))}
    r = alerts.plan_pushes(active, mem, S, at(12))
    assert r["push"] == ["a"] and not r["digest"]
    r = alerts.plan_pushes(active, r["memory"], S, at(12, 1))
    assert r["push"] == []
    # nächster Morgen: Erinnerung in der Sammelmeldung
    r = alerts.plan_pushes(active, r["memory"], S, at(7, 0, day=11))
    assert r["push"] == ["a"] and r["digest"]
    r = alerts.plan_pushes(active, r["memory"], S, at(8, 0, day=11))
    assert r["push"] == []


def test_night_problems_wait_for_morning():
    mem = {"known": {}, "digest_day": "2026-12-10"}
    active = {"a": cond("window", at(23, 0))}
    r = alerts.plan_pushes(active, mem, S, at(23, 30))
    assert r["push"] == []
    r = alerts.plan_pushes(active, r["memory"], S, at(6, 59, day=11))
    assert r["push"] == []
    r = alerts.plan_pushes(active, r["memory"], S, at(7, 0, day=11))
    assert r["push"] == ["a"] and r["digest"]


def test_evening_push_is_not_repeated_next_morning():
    mem = {"known": {}, "digest_day": "2026-12-10"}
    active = {"a": cond("battery", at(20))}
    r = alerts.plan_pushes(active, mem, S, at(20))
    r = alerts.plan_pushes(active, r["memory"], S, at(7, 0, day=11))
    assert r["push"] == []  # erst 11 Std. her
    r = alerts.plan_pushes(active, r["memory"], S, at(7, 0, day=12))
    assert r["push"] == ["a"]


def test_restart_gap_does_not_push_again():
    mem = {"known": {}, "digest_day": "2026-12-10"}
    active = {"a": cond("offline", at(10))}
    r = alerts.plan_pushes(active, mem, S, at(12))
    # nach Neustart 30 Min. nicht aktiv (Schwelle läuft neu), dann wieder da
    r = alerts.plan_pushes({}, r["memory"], S, at(12, 30))
    r = alerts.plan_pushes(active, r["memory"], S, at(13))
    assert r["push"] == []
    # nach mehr als 3 Std. weg gilt es als neu
    r = alerts.plan_pushes({}, r["memory"], S, at(16, 1))
    assert r["memory"]["known"] == {}
    r = alerts.plan_pushes(active, r["memory"], S, at(16, 2))
    assert r["push"] == ["a"]


def test_message_texts():
    p = [cond("battery", at(1), "Bad: Akku bei 8 %.")]
    assert alerts.message(p, False) == ("Heizung: Akku schwach", "Bad: Akku bei 8 %.")
    title, text = alerts.message(p + [cond("window", at(1), "Fenster offen")], True)
    assert title == "Heizung: noch offen" and text.count("\n") == 1
    assert alerts.fmt_num(17.25) == "17,2" or alerts.fmt_num(17.25) == "17,3"
    assert alerts.fmt_clock(at(23, 5, day=9), at(1)) == "gestern 23:05"
