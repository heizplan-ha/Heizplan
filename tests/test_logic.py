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
    return logic.desired_state(
        r or room(), dict(logic.DEFAULT_SETTINGS), mode or {"type": "plan"}, override, window, 5.0, now or MON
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
    assert desired(now=now)["kind"] == "plan"
    assert desired(now=now)["temp"] == 18
    assert desired(override=boost, now=now)["temp"] == 23
    assert desired(override=boost, mode={"type": "away"}, now=now)["kind"] == "away"
    assert desired(override=boost, mode={"type": "away"}, now=now)["temp"] == 16
    assert desired(mode={"type": "frost"}, now=now)["temp"] == 7
    assert desired(mode={"type": "frost"}, window=True, now=now)["kind"] == "window"
    assert desired(mode={"type": "frost"}, window=True, now=now)["temp"] == 5


def test_abgelaufene_ausnahmen():
    now = MON.replace(hour=12)
    past = (now - timedelta(minutes=1)).isoformat()
    assert desired(override={"kind": "manual", "temp": 25, "until": past}, now=now)["kind"] == "plan"
    assert desired(mode={"type": "vacation", "until": past}, now=now)["kind"] == "plan"
    assert logic.mode_expired({"type": "vacation", "until": past}, now)
    assert not logic.mode_expired({"type": "away"}, now)
    assert logic.override_expired({"until": past}, now)


def test_urlaub_bis():
    now = MON.replace(hour=12)
    until = (now + timedelta(days=3)).isoformat()
    d = desired(mode={"type": "vacation", "until": until}, now=now)
    assert d["kind"] == "vacation" and d["temp"] == 16


def test_stufen_pro_raum():
    r = room(levels={"komfort": 23, "eco": 19, "nacht": 16})
    assert desired(r, now=MON.replace(hour=7))["temp"] == 23


def test_round_step():
    assert logic.round_step(21.3, 0.5) == 21.5
    assert logic.round_step(21.2, 0.5) == 21.0
    assert logic.round_step(21.26, 0.1) == 21.3
