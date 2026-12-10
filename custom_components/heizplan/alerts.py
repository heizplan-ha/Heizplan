"""Warnungen: wann ein Problem gemeldet wird (ohne Home-Assistant-Abhängigkeiten, gut testbar).

Die Steuerung liefert bei jeder Auswertung die gerade zutreffenden Bedingungen
(``conditions``: Schlüssel -> Problem mit ``since``). Daraus wird hier entschieden,
welche Probleme aktiv sind (Schwelle überschritten), was sofort aufs Handy geht,
was bis zum Morgen wartet und wann täglich erinnert wird.
"""

from __future__ import annotations

from datetime import datetime, time, timedelta
from typing import Any

KINDS = ["target", "cold", "window", "error", "battery", "offline"]

KIND_LABEL = {
    "target": "Thermostat übernimmt nicht",
    "cold": "Raum wird nicht warm",
    "window": "Fenster lange offen",
    "error": "Heizplan hat ein Problem",
    "battery": "Akku schwach",
    "offline": "Gerät nicht erreichbar",
}

# Einstellungen und ihre Standardwerte stehen in logic.DEFAULT_SETTINGS.

# Bis eine Erinnerung fällig ist (Morgen-Sammelmeldung)
REMIND_AFTER = timedelta(hours=12)
# So lange merkt sich Heizplan ein verschwundenes Problem (z. B. über einen Neustart hinweg),
# damit es danach nicht erneut als „neu“ aufs Handy geht. Länger als die größte Schwelle.
FORGET_AFTER = timedelta(hours=3)
# Akku gilt erst wieder als gut, wenn er so viel über der Schwelle liegt (kein Flattern 10/11 %).
BATTERY_HYSTERESIS = 5


def threshold(kind: str, settings: dict[str, Any]) -> timedelta:
    minutes = {
        "target": settings.get("alert_target_min", 15),
        "cold": settings.get("alert_cold_min", 120),
        "window": settings.get("alert_window_min", 30),
        "offline": settings.get("alert_offline_min", 30),
    }.get(kind, 0)
    return timedelta(minutes=float(minutes))


def parse_hhmm(value: str, fallback: str) -> time:
    try:
        hh, mm = str(value).split(":")
        return time(int(hh), int(mm))
    except (ValueError, TypeError):
        hh, mm = fallback.split(":")
        return time(int(hh), int(mm))


def in_quiet(now: datetime, settings: dict[str, Any]) -> bool:
    start = parse_hhmm(settings.get("quiet_start", "22:00"), "22:00")
    end = parse_hhmm(settings.get("quiet_end", "07:00"), "07:00")
    t = now.time().replace(second=0, microsecond=0, tzinfo=None)
    if start == end:
        return False
    if start < end:
        return start <= t < end
    return t >= start or t < end


def active_problems(conditions: dict[str, dict[str, Any]], settings: dict[str, Any], now: datetime) -> dict[str, dict[str, Any]]:
    """Bedingungen, die lange genug bestehen und deren Art nicht abgeschaltet ist."""
    off = set(settings.get("alerts_off") or [])
    result = {}
    for key, cond in conditions.items():
        if cond["kind"] in off:
            continue
        wait = cond.get("after", threshold(cond["kind"], settings))
        if now - cond["since"] >= wait:
            result[key] = cond
    return result


def battery_low(level: float, was_low: bool, limit: float) -> bool:
    if was_low:
        return level < limit + BATTERY_HYSTERESIS
    return level <= limit


def plan_pushes(
    active: dict[str, dict[str, Any]],
    memory: dict[str, Any],
    settings: dict[str, Any],
    now: datetime,
) -> dict[str, Any]:
    """Entscheidet, was jetzt aufs Handy geht, und schreibt das Gedächtnis fort.

    ``memory``: {"known": {key: {"pushed": iso|None, "seen": iso}}, "digest_day": "YYYY-MM-DD"}
    Rückgabe: {"push": [keys], "digest": bool, "memory": neues Gedächtnis}
    """
    known: dict[str, dict[str, Any]] = {k: dict(v) for k, v in (memory.get("known") or {}).items()}
    digest_day = memory.get("digest_day")
    now_iso = now.isoformat()

    for key in active:
        entry = known.setdefault(key, {"pushed": None})
        entry["seen"] = now_iso
    for key in list(known):
        if key in active:
            continue
        seen = parse_iso(known[key].get("seen"))
        if seen is None or now - seen > FORGET_AFTER:
            del known[key]

    quiet = in_quiet(now, settings)
    push: list[str] = []
    digest = False

    end = parse_hhmm(settings.get("quiet_end", "07:00"), "07:00")
    today = now.date().isoformat()
    if digest_day != today and now.time().replace(tzinfo=None) >= end and not quiet:
        digest_day = today
        for key in active:
            pushed = parse_iso(known[key].get("pushed"))
            if pushed is None or now - pushed >= REMIND_AFTER:
                push.append(key)
        digest = bool(push)
    elif not quiet:
        push = [key for key in active if known[key].get("pushed") is None]

    for key in push:
        known[key]["pushed"] = now_iso
    return {"push": push, "digest": digest, "memory": {"known": known, "digest_day": digest_day}}


def parse_iso(value: str | None) -> datetime | None:
    if not value:
        return None
    try:
        return datetime.fromisoformat(value)
    except ValueError:
        return None


def fmt_num(value: float, digits: int = 1) -> str:
    return f"{float(value):.{digits}f}".replace(".", ",")


def fmt_clock(value: datetime, now: datetime) -> str:
    clock = value.strftime("%H:%M")
    if value.date() == now.date():
        return clock
    if value.date() == (now - timedelta(days=1)).date():
        return f"gestern {clock}"
    return value.strftime("%d.%m. ") + clock


def message(problems: list[dict[str, Any]], digest: bool) -> tuple[str, str]:
    """Titel und Text für eine Handy-Nachricht."""
    if digest:
        title = "Heizung: noch offen" if len(problems) > 1 else "Heizung: noch offen – " + KIND_LABEL[problems[0]["kind"]]
    elif len(problems) == 1:
        title = "Heizung: " + KIND_LABEL[problems[0]["kind"]]
    else:
        title = f"Heizung: {len(problems)} Probleme"
    text = "\n".join(p["text"] for p in problems)
    return title, text
