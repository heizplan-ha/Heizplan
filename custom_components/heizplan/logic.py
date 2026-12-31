"""Reine Heizplan-Logik ohne Home-Assistant-Abhängigkeiten (gut testbar).

Datenmodell
-----------
Wochenplan: {"mon": [{"start": "00:00", "level": "nacht"}, ...], ... "sun": [...]}
Jeder Tag beginnt mit einem Block um 00:00. Ein Block gilt bis zum Start des nächsten,
der letzte bis Mitternacht.
"""

from __future__ import annotations

from datetime import datetime, timedelta
from typing import Any

DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"]
LEVELS = ["komfort", "eco", "nacht"]  # Standard-Stufen (IDs) für neue Installationen

DEFAULT_LEVELS = {"komfort": 21.0, "eco": 18.0, "nacht": 17.0}

PALETTE = ["rot", "orange", "bernstein", "gruen", "tuerkis", "hellblau", "blau", "nachtblau", "violett", "grau"]

DEFAULT_LEVEL_DEFS = [
    {"id": "komfort", "name": "Komfort", "color": "orange"},
    {"id": "eco", "name": "Eco", "color": "hellblau"},
    {"id": "nacht", "name": "Nacht", "color": "nachtblau"},
]

MAX_LEVELS = 6

DEFAULT_SETTINGS = {
    "away_temp": 16.0,
    "manual_hours": 2.0,
    "window_delay": 60,
    "window_after_min": 5,
    # Warnungen (siehe alerts.py)
    "notify_service": "",
    "alerts_off": [],
    "alert_battery": 10,
    "alert_offline_min": 30,
    "alert_window_min": 30,
    "alert_cold_delta": 2.0,
    "alert_cold_min": 120,
    "alert_target_min": 15,
    "quiet_start": "22:00",
    "quiet_end": "07:00",
    # Länger weg: nach so vielen Stunden fragen, ob „Abwesend“ starten soll (siehe presence.py)
    "away_hint": True,
    "away_hint_hours": 12,
    # Verknüpfung „Heizung“ auf der Übersicht (siehe overview.py)
    "overview_shortcut": True,
}

MODES = ["plan", "away"]


def default_day(weekend: bool) -> list[dict[str, str]]:
    if weekend:
        return [
            {"start": "00:00", "level": "nacht"},
            {"start": "08:00", "level": "komfort"},
            {"start": "22:30", "level": "nacht"},
        ]
    return [
        {"start": "00:00", "level": "nacht"},
        {"start": "06:00", "level": "komfort"},
        {"start": "08:00", "level": "eco"},
        {"start": "17:00", "level": "komfort"},
        {"start": "22:00", "level": "nacht"},
    ]


def default_week(level_ids: list[str] | None = None) -> dict[str, list[dict[str, str]]]:
    """Standard-Woche; Stufen, die es nicht gibt, werden durch die erste vorhandene ersetzt."""
    week = {day: default_day(day in ("sat", "sun")) for day in DAYS}
    if level_ids:
        return replace_level(week, {l: level_ids[0] for l in LEVELS if l not in level_ids}, level_ids)
    return week


def replace_level(week: dict[str, Any], mapping: dict[str, str], allowed: list[str]) -> dict[str, list[dict[str, str]]]:
    """Stufen in einer Woche ersetzen und danach zusammenfassen."""
    out = {}
    for day in DAYS:
        blocks = [{"start": b["start"], "level": mapping.get(b["level"], b["level"])} for b in week[day]]
        out[day] = normalize_day(blocks, allowed)
    return out


def to_minutes(hhmm: str) -> int:
    h, m = hhmm.split(":")
    value = int(h) * 60 + int(m)
    if not 0 <= value < 24 * 60:
        raise ValueError(f"Ungültige Uhrzeit: {hhmm}")
    return value


def from_minutes(minutes: int) -> str:
    return f"{minutes // 60:02d}:{minutes % 60:02d}"


def normalize_day(blocks: list[dict[str, Any]], allowed: list[str] | None = None) -> list[dict[str, str]]:
    """Prüft und bereinigt einen Tag: sortiert, 15-Minuten-Raster, Start 00:00,
    aufeinanderfolgende gleiche Stufen zusammengefasst."""
    if not blocks:
        raise ValueError("Ein Tag braucht mindestens einen Block")
    items = []
    for block in blocks:
        level = block.get("level")
        if level not in (allowed if allowed is not None else LEVELS):
            raise ValueError(f"Unbekannte Stufe: {level}")
        minutes = to_minutes(str(block.get("start")))
        if minutes % 15:
            raise ValueError("Zeiten müssen im 15-Minuten-Raster liegen")
        items.append((minutes, level))
    items.sort()
    if items[0][0] != 0:
        raise ValueError("Der erste Block muss um 00:00 beginnen")
    result: list[dict[str, str]] = []
    last_minutes = None
    for minutes, level in items:
        if minutes == last_minutes:
            raise ValueError("Zwei Blöcke beginnen zur selben Zeit")
        last_minutes = minutes
        if result and result[-1]["level"] == level:
            continue
        result.append({"start": from_minutes(minutes), "level": level})
    return result


def normalize_week(week: dict[str, Any], allowed: list[str] | None = None) -> dict[str, list[dict[str, str]]]:
    return {day: normalize_day(week[day], allowed) for day in DAYS}


def level_temp(room: dict[str, Any], level: str) -> float:
    temps = room.get("levels", {})
    if level in temps:
        return float(temps[level])
    if "eco" in temps:
        return float(temps["eco"])
    return float(next(iter(temps.values()), 18.0))


def level_at(week: dict[str, list[dict[str, str]]], now: datetime) -> tuple[str, datetime]:
    """Stufe, die zum Zeitpunkt gilt, und Zeitpunkt des nächsten Wechsels."""
    day = DAYS[now.weekday()]
    minute = now.hour * 60 + now.minute
    blocks = week[day]
    level = blocks[0]["level"]
    next_change = None
    for block in blocks:
        start = to_minutes(block["start"])
        if start <= minute:
            level = block["level"]
        else:
            next_change = start
            break
    midnight = now.replace(hour=0, minute=0, second=0, microsecond=0)
    if next_change is not None:
        return level, midnight + timedelta(minutes=next_change)
    # Bis Mitternacht oder weiter, wenn der nächste Tag mit derselben Stufe beginnt
    nxt = midnight + timedelta(days=1)
    for _ in range(7):
        nday = week[DAYS[nxt.weekday()]]
        if nday[0]["level"] != level:
            return level, nxt
        if len(nday) > 1:
            return level, nxt + timedelta(minutes=to_minutes(nday[1]["start"]))
        nxt += timedelta(days=1)
    return level, nxt


def round_step(value: float, step: float) -> float:
    if step <= 0:
        step = 0.5
    return round(round(value / step) * step, 2)


def parse_dt(value: str | None) -> datetime | None:
    if not value:
        return None
    return datetime.fromisoformat(value)


def normalize_mode(mode: dict[str, Any] | None, settings: dict[str, Any]) -> dict[str, Any]:
    """Alte Modi (Urlaub, Frostschutz bis Version 0.1) auf „Abwesend“ abbilden."""
    mode = dict(mode or {})
    mtype = mode.get("type", "plan")
    if mtype == "vacation":
        return {"type": "away", "until": mode.get("until"), "temp": float(settings.get("away_temp", 16.0))}
    if mtype == "frost":
        return {"type": "away", "until": None, "temp": float(settings.get("frost_temp", 7.0))}
    if mtype == "away":
        result = {"type": "away", "until": mode.get("until"), "temp": float(mode.get("temp", settings.get("away_temp", 16.0)))}
        if mode.get("auto_end"):  # endet, sobald jemand nach Hause kommt
            result["auto_end"] = True
        return result
    return {"type": "plan", "until": None}


def layers(
    room: dict[str, Any],
    week: dict[str, Any],
    mode: dict[str, Any],
    override: dict[str, Any] | None,
    window_open: bool,
    off_temp: float,
    now: datetime,
) -> list[dict[str, Any]]:
    """Alle gerade zutreffenden Einstellungen, nach Vorrang sortiert:
    Fenster offen > Abwesend > Boost/Hand-Änderung > Wochenplan (gilt immer)."""
    result: list[dict[str, Any]] = []
    if window_open:
        result.append({"kind": "window", "temp": float(off_temp), "level": None, "until": None})
    if mode.get("type") == "away":
        until = parse_dt(mode.get("until"))
        if until is None or until > now:
            result.append({"kind": "away", "temp": float(mode["temp"]), "level": None, "until": until})
    if override:
        until = parse_dt(override.get("until"))
        if until is None or until > now:  # ohne Ende: bis auf Weiteres
            result.append({"kind": override["kind"], "temp": float(override["temp"]), "level": None, "until": until})
    level, next_change = level_at(week, now)
    result.append({"kind": "plan", "temp": level_temp(room, level), "level": level, "until": next_change})
    return result


def desired_state(
    room: dict[str, Any],
    week: dict[str, Any],
    settings: dict[str, Any],
    mode: dict[str, Any],
    override: dict[str, Any] | None,
    window_open: bool,
    off_temp: float,
    now: datetime,
) -> dict[str, Any]:
    """Die oberste zutreffende Einstellung gilt; dazu alle darunterliegenden."""
    stack = layers(room, week, normalize_mode(mode, settings), override, window_open, off_temp, now)
    active = dict(stack[0])
    active["plan"] = stack[-1]
    active["below"] = stack[1:]
    return active


def away_hint_step(
    memory: dict[str, Any],
    home: bool | None,
    left_at: datetime | None,
    mode_away: bool,
    settings: dict[str, Any],
    may_send: bool,
    now: datetime,
) -> tuple[dict[str, Any], str | None]:
    """Länger weg: entscheidet, ob jetzt nach „Abwesend“ gefragt wird.

    ``home``: jemand da / alle weg / None = unbekannt (dann nichts senden, aber weiterzählen).
    ``memory``: since = seit wann alle weg sind, count = Neubeginn der Zählung nach einem
    beendeten „Abwesend“, asked = schon gefragt, shown = Nachricht auf dem Handy
    ("ask" oder "started"), mode_away = beim letzten Mal lief „Abwesend“.
    Rückgabe: (neues Gedächtnis, None | "ask" | "clear")
    """
    shown = memory.get("shown")
    if home:
        return {}, "clear" if shown else None
    new = dict(memory)
    if home is False:
        new.setdefault("since", (left_at or now).isoformat())
    if mode_away:
        new["mode_away"] = True
    elif new.pop("mode_away", False):
        # Während der Abwesenheit beendet: erst nach der vollen Zeit wieder fragen
        new["count"] = now.isoformat()
        new.pop("asked", None)
    enabled = settings.get("away_hint", True)
    if (shown == "ask" and (mode_away or not enabled)) or (shown == "started" and not mode_away):
        new["shown"] = None
        return new, "clear"
    if home is None or mode_away or not enabled or not may_send or new.get("asked"):
        return new, None
    start = max(parse_dt(new[key]) for key in ("since", "count") if new.get(key))
    if now - start < timedelta(hours=float(settings.get("away_hint_hours", 12))):
        return new, None
    new.update(asked=True, shown="ask")
    return new, "ask"


def mode_expired(mode: dict[str, Any], now: datetime) -> bool:
    if mode.get("type") not in ("away", "vacation"):
        return False
    until = parse_dt(mode.get("until"))
    return until is not None and until <= now


def override_expired(override: dict[str, Any] | None, now: datetime) -> bool:
    if not override:
        return False
    until = parse_dt(override.get("until"))
    return until is not None and until <= now


def migrate(stored: dict[str, Any]) -> dict[str, Any]:
    """Speicherstand auf das Modell mit frei definierbaren Stufen und mehreren Plänen heben (ab 0.3.0)."""
    data = dict(stored)
    if not data.get("levels"):
        data["levels"] = [dict(x) for x in DEFAULT_LEVEL_DEFS]
    ids = [l["id"] for l in data["levels"]]
    rooms = [dict(r) for r in data.get("rooms", [])]
    if not data.get("plans"):
        weeks = {}
        for r in rooms:
            try:
                weeks[r["id"]] = normalize_week(r["week"], ids) if r.get("week") else default_week(ids)
            except (KeyError, ValueError):
                weeks[r["id"]] = default_week(ids)
        data["plans"] = [{"id": "normal", "name": "Normal", "weeks": weeks}]
    for r in rooms:
        r.pop("week", None)
        r.setdefault("levels", dict(DEFAULT_LEVELS))
    data["rooms"] = rooms
    # ab 0.4.0: ein gemeinsamer Wochenplan je Plan, Räume nur bei eigenen Zeiten abweichend
    plans = []
    for plan in data["plans"]:
        plan = dict(plan)
        weeks = dict(plan.get("weeks", {}))
        if "week" not in plan:
            first = next((weeks[r["id"]] for r in rooms if r["id"] in weeks), None)
            plan["week"] = first or default_week(ids)
        plan["weeks"] = weeks
        plans.append(plan)
    data["plans"] = plans
    for r in rooms:
        if "own_week" not in r:
            r["own_week"] = any(p["weeks"].get(r["id"]) not in (None, p["week"]) for p in plans)
    for plan in plans:
        for r in rooms:
            if r["own_week"]:
                plan["weeks"].setdefault(r["id"], plan["week"])
            else:
                plan["weeks"].pop(r["id"], None)
    plan_ids = [p["id"] for p in data["plans"]]
    if data.get("active_plan") not in plan_ids:
        data["active_plan"] = plan_ids[0]
    return data


def after_close_starts(
    open_since: datetime,
    closed: datetime,
    delay: timedelta,
    after: timedelta,
    prev_closed: datetime | None,
) -> bool:
    """Startet beim Schließen eines Fensters eine Nachlaufzeit?

    Ja, wenn das Fenster lange genug offen war, dass die Heizung aus ging, oder wenn es
    während eines noch laufenden Nachlaufs kurz wieder geöffnet wurde.
    """
    if after <= timedelta(0):
        return False
    if closed - open_since >= delay:
        return True
    return prev_closed is not None and open_since < prev_closed + after


def after_close_until(closed_times: list[datetime], after: timedelta, now: datetime) -> datetime | None:
    """Ende des längsten noch laufenden Nachlaufs, sonst None."""
    if after <= timedelta(0):
        return None
    ends = [t + after for t in closed_times if now < t + after]
    return max(ends) if ends else None

