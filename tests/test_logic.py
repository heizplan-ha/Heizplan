"""Tests der reinen Heizplan-Logik (ohne Home Assistant)."""

import importlib.util
from datetime import datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

import pytest

_spec = importlib.util.spec_from_file_location(
    "heizplan_logic", Path(__file__).parents[1] / "custom_components/heizplan/logic.py"
)
logic = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(logic)

TZ = ZoneInfo("Europe/Berlin")
MON = datetime(2026, 12, 7, 0, 0, tzinfo=TZ)  # Montag


def room(**kw):
    r = {"id": "r1", "levels": dict(logic.DEFAULT_LEVELS), "week": logic.default_week()}
    r.update(kw)
    return r


def desired(r=None, mode=None, override=None, window=False, now=None):
    r = r or room()
    return logic.desired_state(
        r, r["week"], dict(logic.DEFAULT_SETTINGS), mode or {"type": "plan"}, override, window, 5.0, now or MON
    )


def test_level_at_werktag():
    week = logic.default_week()
    assert logic.level_at(week, MON.replace(hour=5, minute=59)) == ("nacht", MON.replace(hour=6))
    assert logic.level_at(week, MON.replace(hour=6)) == ("komfort", MON.replace(hour=8))
    assert logic.level_at(week, MON.replace(hour=12)) == ("eco", MON.replace(hour=17))


def test_level_at_ueber_mitternacht():
    week = logic.default_week()
    # Montag 22:00 Nacht bis Dienstag 06:00 (Dienstag beginnt auch mit Nacht)
    level, until = logic.level_at(week, MON.replace(hour=23))
    assert level == "nacht"
    assert until == MON + timedelta(days=1, hours=6)


def test_level_at_sonntag_nach_montag():
    week = logic.default_week()
    sun = MON + timedelta(days=6, hours=23)
    assert sun.weekday() == 6
    assert logic.level_at(week, sun) == ("nacht", MON + timedelta(days=7, hours=6))


def test_level_at_ganzer_tag_eine_stufe():
    week = {d: [{"start": "00:00", "level": "eco"}] for d in logic.DAYS}
    level, until = logic.level_at(week, MON.replace(hour=10))
    assert level == "eco"
    assert until >= MON + timedelta(days=7)


def test_normalize_day():
    day = logic.normalize_day(
        [
            {"start": "06:00", "level": "komfort"},
            {"start": "00:00", "level": "nacht"},
            {"start": "07:00", "level": "komfort"},
        ]
    )
    assert day == [{"start": "00:00", "level": "nacht"}, {"start": "06:00", "level": "komfort"}]


@pytest.mark.parametrize(
    "blocks",
    [
        [],
        [{"start": "01:00", "level": "eco"}],
        [{"start": "00:00", "level": "warm"}],
        [{"start": "00:00", "level": "eco"}, {"start": "06:10", "level": "komfort"}],
        [{"start": "00:00", "level": "eco"}, {"start": "24:00", "level": "komfort"}],
        [{"start": "00:00", "level": "eco"}, {"start": "00:00", "level": "komfort"}],
    ],
)
def test_normalize_day_fehler(blocks):
    with pytest.raises(ValueError):
        logic.normalize_day(blocks)


def test_vorrang():
    now = MON.replace(hour=12)
    later = (now + timedelta(hours=1)).isoformat()
    boost = {"kind": "boost", "temp": 23, "until": later}
    away = {"type": "away", "temp": 16, "until": None}
    assert desired(now=now)["kind"] == "plan"
    assert desired(now=now)["temp"] == 18
    assert desired(override=boost, now=now)["temp"] == 23
    d = desired(override=boost, mode=away, now=now)
    assert d["kind"] == "away" and d["temp"] == 16
    assert [x["kind"] for x in d["below"]] == ["boost", "plan"]
    d = desired(mode=away, window=True, now=now)
    assert d["kind"] == "window" and d["temp"] == 5
    assert [x["kind"] for x in d["below"]] == ["away", "plan"]
    assert desired(now=now)["below"] == []


def test_abwesend_varianten():
    now = MON.replace(hour=12)
    bis = (now + timedelta(days=3)).isoformat()
    vorbei = (now - timedelta(minutes=1)).isoformat()
    assert desired(mode={"type": "away", "temp": 7, "until": None}, now=now)["temp"] == 7
    d = desired(mode={"type": "away", "temp": 15, "until": bis}, now=now)
    assert d["kind"] == "away" and d["temp"] == 15
    assert desired(mode={"type": "away", "temp": 15, "until": vorbei}, now=now)["kind"] == "plan"
    assert logic.mode_expired({"type": "away", "until": vorbei}, now)
    assert not logic.mode_expired({"type": "away", "until": None}, now)
    assert not logic.mode_expired({"type": "away", "until": bis}, now)


def test_alte_modi_werden_abwesend():
    s = {"away_temp": 16.0, "frost_temp": 7.0}
    assert logic.normalize_mode({"type": "frost"}, s) == {"type": "away", "until": None, "temp": 7.0}
    assert logic.normalize_mode({"type": "vacation", "until": "x"}, s)["type"] == "away"
    assert logic.normalize_mode(None, s) == {"type": "plan", "until": None}


def test_abgelaufene_ausnahmen():
    now = MON.replace(hour=12)
    past = (now - timedelta(minutes=1)).isoformat()
    assert desired(override={"kind": "manual", "temp": 25, "until": past}, now=now)["kind"] == "plan"
    assert logic.override_expired({"until": past}, now)
    # ohne Ende: bis auf Weiteres
    assert not logic.override_expired({"until": None}, now)
    assert desired(override={"kind": "manual", "temp": 23, "until": None}, now=now)["temp"] == 23


def test_stufen_pro_raum():
    r = room(levels={"komfort": 23, "eco": 19, "nacht": 16})
    assert desired(r, now=MON.replace(hour=7))["temp"] == 23


def test_round_step():
    assert logic.round_step(21.3, 0.5) == 21.5
    assert logic.round_step(21.2, 0.5) == 21.0
    assert logic.round_step(21.26, 0.1) == 21.3


def test_migration_alter_stand():
    alt = {"rooms": [{"id": "r1", "name": "Bad", "climate": "climate.bad", "levels": {"komfort": 22, "eco": 18, "nacht": 17}, "week": logic.default_week()}]}
    neu = logic.migrate(alt)
    assert [l["name"] for l in neu["levels"]] == ["Komfort", "Eco", "Nacht"]
    assert neu["plans"][0]["name"] == "Normal" and neu["plans"][0]["week"] == logic.default_week()
    assert neu["rooms"][0]["own_week"] is False
    assert neu["active_plan"] == "normal"
    assert "week" not in neu["rooms"][0]
    assert logic.migrate(neu) == neu  # zweimal migrieren ändert nichts


def test_stufe_ersetzen():
    week = logic.default_week()
    neu = logic.replace_level(week, {"eco": "komfort"}, ["komfort", "nacht"])
    # Werktag: Nacht, Komfort ab 6, (Eco→Komfort) zusammengefasst, Nacht ab 22
    assert neu["mon"] == [
        {"start": "00:00", "level": "nacht"},
        {"start": "06:00", "level": "komfort"},
        {"start": "22:00", "level": "nacht"},
    ]


def test_unbekannte_stufe_nimmt_eco():
    r = room(levels={"komfort": 21, "eco": 18, "nacht": 17})
    assert logic.level_temp(r, "weg") == 18


def test_default_week_mit_eigenen_stufen():
    w = logic.default_week(["warm", "kalt"])
    assert {b["level"] for d in logic.DAYS for b in w[d]} == {"warm"}


def test_migration_gemeinsame_woche():
    w = logic.default_week()
    anders = logic.replace_level(w, {"eco": "komfort"}, logic.LEVELS)
    alt = {
        "levels": [dict(x) for x in logic.DEFAULT_LEVEL_DEFS],
        "plans": [{"id": "normal", "name": "Normal", "weeks": {"a": w, "b": w, "c": anders}}],
        "active_plan": "normal",
        "rooms": [{"id": i, "name": i, "climate": "climate." + i, "levels": dict(logic.DEFAULT_LEVELS)} for i in "abc"],
    }
    neu = logic.migrate(alt)
    plan = neu["plans"][0]
    assert plan["week"] == w
    assert [r["own_week"] for r in neu["rooms"]] == [False, False, True]
    assert list(plan["weeks"]) == ["c"]
    assert logic.migrate(neu) == neu


# ---------------------------------------------------------------- Nachlauf nach dem Fenster
def _t(minute, second=0):
    return datetime(2026, 12, 14, 12, minute, second, tzinfo=TZ)


def test_after_close_starts_only_after_heating_was_off():
    delay, after = timedelta(seconds=60), timedelta(minutes=5)
    # 10 Minuten gelüftet: Nachlauf startet
    assert logic.after_close_starts(_t(0), _t(10), delay, after, None)
    # nur 30 s auf: Heizung war nie aus, kein Nachlauf
    assert not logic.after_close_starts(_t(0), _t(0, 30), delay, after, None)
    # Nachlauf aus (0 Minuten)
    assert not logic.after_close_starts(_t(0), _t(10), delay, timedelta(0), None)
    # während des Nachlaufs kurz wieder auf: Nachlauf beginnt von vorn
    assert logic.after_close_starts(_t(12), _t(12, 20), delay, after, _t(10))
    # kurz auf, nachdem der Nachlauf schon vorbei war: nichts
    assert not logic.after_close_starts(_t(16), _t(16, 20), delay, after, _t(10))


def test_after_close_until():
    after = timedelta(minutes=5)
    assert logic.after_close_until([_t(10)], after, _t(12)) == _t(15)
    assert logic.after_close_until([_t(10)], after, _t(15)) is None
    # zwei Fenster: das später geschlossene bestimmt das Ende
    assert logic.after_close_until([_t(10), _t(13)], after, _t(14)) == _t(18)
    assert logic.after_close_until([_t(10)], timedelta(0), _t(11)) is None
    assert logic.after_close_until([], after, _t(11)) is None


# ---- Länger weg: Frage nach „Abwesend“
def _hint(memory, home, now, mode_away=False, may_send=True, left=None, **settings):
    return logic.away_hint_step(memory, home, left, mode_away, {"away_hint": True, "away_hint_hours": 12, **settings}, may_send, now)


T0 = datetime(2026, 12, 10, 18, 0)


def test_away_hint_asks_once_after_threshold():
    m, a = _hint({}, False, T0 + timedelta(minutes=1), left=T0)
    assert a is None and m["since"] == T0.isoformat()
    # Zonenwechsel oder Neustart (späteres left) setzt die Zählung nicht zurück
    m, a = _hint(m, False, T0 + timedelta(hours=11, minutes=59), left=T0 + timedelta(hours=5))
    assert a is None
    m, a = _hint(m, False, T0 + timedelta(hours=12))
    assert a == "ask"
    m, a = _hint(m, False, T0 + timedelta(hours=40))
    assert a is None


def test_away_hint_waits_for_quiet_end_and_known_presence():
    m, _ = _hint({}, False, T0, left=T0)
    m, a = _hint(m, False, T0 + timedelta(hours=12), may_send=False)
    assert a is None and not m.get("asked")
    m, a = _hint(m, None, T0 + timedelta(hours=13))
    assert a is None
    assert _hint(m, False, T0 + timedelta(hours=14))[1] == "ask"


def test_away_hint_cleared_on_return():
    m, a = _hint({"since": T0.isoformat()}, False, T0 + timedelta(hours=12))
    assert a == "ask"
    assert _hint(m, True, T0 + timedelta(hours=13)) == ({}, "clear")
    assert _hint({}, True, T0) == ({}, None)


def test_away_hint_silent_while_mode_away_and_restarts_after():
    m, a = _hint({}, False, T0, mode_away=True, left=T0)
    m, a = _hint(m, False, T0 + timedelta(hours=30), mode_away=True)
    assert a is None
    end = T0 + timedelta(hours=48)
    m, a = _hint(m, False, end)
    assert a is None
    assert _hint(m, False, end + timedelta(hours=11))[1] is None
    assert _hint(m, False, end + timedelta(hours=12))[1] == "ask"


def test_away_hint_messages_follow_mode():
    ask = {"since": T0.isoformat(), "asked": True, "shown": "ask"}
    assert _hint(ask, False, T0, mode_away=True)[1] == "clear"
    assert _hint(ask, False, T0, away_hint=False)[1] == "clear"
    started = {**ask, "shown": "started"}
    m, a = _hint(started, False, T0, mode_away=True)
    assert a is None
    assert _hint(m, False, T0)[1] == "clear"


def test_away_hint_unknown_from_start():
    assert _hint({}, None, T0) == ({}, None)
    assert _hint({}, False, T0, away_hint=False, left=T0)[1] is None


def test_auto_end_survives_normalize():
    m = {"type": "away", "until": None, "temp": 16.0, "auto_end": True}
    assert logic.normalize_mode(m, {}) == m
    assert "auto_end" not in logic.normalize_mode({"type": "away", "until": None, "temp": 16.0}, {})
