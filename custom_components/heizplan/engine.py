"""Steuerung: entscheidet pro Raum die Zieltemperatur und setzt sie am Thermostat."""

from __future__ import annotations

from collections import deque
from datetime import datetime, timedelta
import logging
from typing import Any
import uuid

from homeassistant.const import STATE_OFF, STATE_ON, STATE_UNAVAILABLE, STATE_UNKNOWN
from homeassistant.core import Context, Event, EventStateChangedData, HomeAssistant, State, callback
from homeassistant.helpers.dispatcher import async_dispatcher_send
from homeassistant.helpers.event import (
    async_call_later,
    async_track_state_change_event,
    async_track_time_interval,
)
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util

from . import logic, overview
from .const import SIGNAL_UPDATE, STORAGE_KEY, STORAGE_VERSION, TICK_SECONDS
from .presence import PresenceWatcher
from .watch import AlertWatcher

_LOGGER = logging.getLogger(__name__)

RESEND_AFTER = timedelta(minutes=2)
# Verspätete Rückmeldungen eigener Befehle (Zigbee-Thermostate melden teils Minuten später)
ECHO_WINDOW = timedelta(minutes=15)


def json_copy(value: Any) -> Any:
    import copy

    return copy.deepcopy(value)


def _iso(value: datetime | None) -> str | None:
    return value.isoformat() if value else None


class HeizplanEngine:
    def __init__(self, hass: HomeAssistant) -> None:
        self.hass = hass
        self.store: Store[dict[str, Any]] = Store(hass, STORAGE_VERSION, STORAGE_KEY)
        self.data: dict[str, Any] = {}
        self.status: dict[str, dict[str, Any]] = {}
        self._sent: dict[str, tuple[float, datetime]] = {}
        self._recent: dict[str, list[tuple[float, datetime]]] = {}
        self._own_contexts: deque[str] = deque(maxlen=100)
        self._unsub_state = None
        self._unsub_tick = None
        self._pending_calls: list = []
        # Fenster, die nach dem Schließen noch nachlaufen: Entität -> Zeitpunkt des Schließens
        self._closed_at: dict[str, datetime] = {}
        self._overview_seen: tuple[bool, bool] | None = None
        self.watcher = AlertWatcher(hass, self)
        self.presence = PresenceWatcher(hass, self)

    # ------------------------------------------------------------------ Laden
    async def async_load(self) -> None:
        stored = await self.store.async_load() or {}
        settings = dict(logic.DEFAULT_SETTINGS)
        settings.update(stored.get("settings", {}))
        migrated = logic.migrate(stored)
        self.data = {
            "settings": settings,
            "levels": migrated["levels"],
            "plans": migrated["plans"],
            "active_plan": migrated["active_plan"],
            "rooms": migrated["rooms"],
            "mode": logic.normalize_mode(stored.get("mode"), settings),
            "overrides": stored.get("overrides", {}),
            "overview_added": stored.get("overview_added", False),
        }
        await self.watcher.async_load()
        await self.presence.async_load()

    def _save(self) -> None:
        self.store.async_delay_save(lambda: self.data, 1)

    async def async_start(self) -> None:
        self._resubscribe()
        self.presence.start()
        self._unsub_tick = async_track_time_interval(
            self.hass, self._tick, timedelta(seconds=TICK_SECONDS)
        )
        self.async_evaluate()

    async def async_stop(self) -> None:
        if self._unsub_state:
            self._unsub_state()
            self._unsub_state = None
        if self._unsub_tick:
            self._unsub_tick()
            self._unsub_tick = None
        for cancel in self._pending_calls:
            cancel()
        self._pending_calls.clear()
        await self.presence.async_stop()
        await self.store.async_save(self.data)

    # ---------------------------------------------------------- Abonnements
    def _resubscribe(self) -> None:
        self.watcher.invalidate()
        if self._unsub_state:
            self._unsub_state()
            self._unsub_state = None
        entities: set[str] = set()
        for room in self.data["rooms"]:
            if room.get("climate"):
                entities.add(room["climate"])
            entities.update(room.get("windows", []))
        if entities:
            self._unsub_state = async_track_state_change_event(
                self.hass, sorted(entities), self._on_state
            )

    @callback
    def _tick(self, _now: datetime) -> None:
        self.async_evaluate()

    @callback
    def _on_state(self, event: Event[EventStateChangedData]) -> None:
        entity_id = event.data["entity_id"]
        new = event.data["new_state"]
        old = event.data["old_state"]
        for room in self.data["rooms"]:
            if room.get("climate") == entity_id:
                self._detect_manual(room, old, new, event.context)
            if entity_id in room.get("windows", []) and new and new.state == STATE_ON:
                delay = float(self.data["settings"]["window_delay"]) + 1
                cancel = async_call_later(self.hass, delay, self._delayed_evaluate)
                self._pending_calls.append(cancel)
            elif entity_id in room.get("windows", []) and new and old and old.state == STATE_ON and new.state == STATE_OFF:
                self._window_closed(entity_id, old, new)
        self.async_evaluate()

    def _after_close(self) -> timedelta:
        return timedelta(minutes=float(self.data["settings"].get("window_after_min", 0)))

    def _window_closed(self, entity_id: str, old: State, new: State) -> None:
        """Fenster zu: Nachlaufzeit starten, wenn die Heizung wegen des Fensters aus war."""
        after = self._after_close()
        if after <= timedelta(0):
            self._closed_at.pop(entity_id, None)
            return
        delay = timedelta(seconds=float(self.data["settings"]["window_delay"]))
        if not logic.after_close_starts(old.last_changed, new.last_changed, delay, after, self._closed_at.get(entity_id)):
            return
        self._closed_at[entity_id] = new.last_changed
        cancel = async_call_later(self.hass, after.total_seconds() + 1, self._delayed_evaluate)
        self._pending_calls.append(cancel)

    @callback
    def _delayed_evaluate(self, _now: datetime) -> None:
        self._pending_calls = self._pending_calls[-20:]
        self.async_evaluate()

    def _detect_manual(self, room, old, new, context: Context) -> None:
        """Hand-Änderung erkennen: Zieltemperatur ändert sich, ohne dass wir sie gesetzt haben."""
        if old is None or new is None:
            return
        if new.state in (STATE_UNAVAILABLE, STATE_UNKNOWN) or old.state in (STATE_UNAVAILABLE, STATE_UNKNOWN):
            return
        new_t = new.attributes.get("temperature")
        old_t = old.attributes.get("temperature")
        if new_t is None or old_t is None or abs(float(new_t) - float(old_t)) < 0.05:
            return
        if context.id in self._own_contexts or (context.parent_id and context.parent_id in self._own_contexts):
            return
        now = dt_util.now()
        recent = [x for x in self._recent.get(room["id"], []) if now - x[1] < ECHO_WINDOW]
        self._recent[room["id"]] = recent
        if any(abs(t - float(new_t)) < 0.05 for t, _ in recent):
            # Rückmeldung auf einen eigenen (evtl. älteren) Befehl, keine Hand-Änderung
            return
        status = self.status.get(room["id"], {})
        if status.get("kind") in ("window", "away"):
            # Diese Zustände haben Vorrang, die Steuerung stellt gleich zurück.
            return
        hours = float(self.data["settings"]["manual_hours"])
        self.data["overrides"][room["id"]] = {
            "kind": "manual",
            "temp": float(new_t),
            "until": _iso(now + timedelta(hours=hours)),
        }
        self._sent[room["id"]] = (float(new_t), now)
        _LOGGER.info("Hand-Änderung in %s: %s °C für %s h", room.get("name"), new_t, hours)
        self._save()

    # ------------------------------------------------------------ Auswertung
    def _window_open(self, room: dict[str, Any], now: datetime) -> bool:
        delay = timedelta(seconds=float(self.data["settings"]["window_delay"]))
        for entity_id in room.get("windows", []):
            state = self.hass.states.get(entity_id)
            if state and state.state == STATE_ON and now - state.last_changed >= delay:
                return True
        return False

    def _window_after_until(self, room: dict[str, Any], now: datetime) -> datetime | None:
        """Ende der Nachlaufzeit, falls ein Fenster dieses Raums gerade nachläuft."""
        after = self._after_close()
        windows = room.get("windows", [])
        for entity_id in [e for e in windows if e in self._closed_at]:
            if logic.after_close_until([self._closed_at[entity_id]], after, now) is None:
                del self._closed_at[entity_id]
        return logic.after_close_until([self._closed_at[e] for e in windows if e in self._closed_at], after, now)

    def _any_window_on(self, room: dict[str, Any]) -> bool:
        return any(
            (s := self.hass.states.get(e)) is not None and s.state == STATE_ON
            for e in room.get("windows", [])
        )

    @callback
    def async_evaluate(self) -> None:
        now = dt_util.now()
        changed = False
        mode = self.data["mode"]
        if logic.mode_expired(mode, now):
            self.data["mode"] = {"type": "plan", "until": None}
            changed = True
        for room_id in list(self.data["overrides"]):
            if logic.override_expired(self.data["overrides"][room_id], now):
                del self.data["overrides"][room_id]
                changed = True
        if changed:
            self._save()

        new_status: dict[str, dict[str, Any]] = {}
        for room in self.data["rooms"]:
            try:
                new_status[room["id"]] = self._evaluate_room(room, now)
                self.watcher.room_error(room["id"], None)
            except Exception as err:  # noqa: BLE001 – ein Raum darf die anderen nicht aufhalten
                _LOGGER.exception("Fehler bei der Auswertung von %s", room.get("name"))
                self.watcher.room_error(room["id"], str(err) or type(err).__name__)
                new_status[room["id"]] = self.status.get(room["id"], {})
        notify = new_status != self.status
        self.status = new_status
        try:
            notify = self.watcher.update(now) or notify
        except Exception:  # noqa: BLE001 – Warnungen dürfen die Steuerung nie stören
            _LOGGER.exception("Fehler bei den Heizplan-Warnungen")
        try:
            self.presence.update(now)
        except Exception:  # noqa: BLE001 – die Frage nach „Abwesend“ darf die Steuerung nie stören
            _LOGGER.exception("Fehler bei der Erkennung längerer Abwesenheit")
        self._update_overview()
        if notify:
            async_dispatcher_send(self.hass, SIGNAL_UPDATE)

    def _update_overview(self) -> None:
        """Verknüpfung auf der Übersicht nachziehen, wenn Heizen beginnt oder endet."""
        seen = (
            bool(self.data["settings"]["overview_shortcut"]),
            any(s.get("hvac_action") == "heating" for s in self.status.values()),
        )
        if seen != self._overview_seen:
            self._overview_seen = seen
            self.hass.async_create_task(self._sync_overview(*seen))

    async def _sync_overview(self, enabled: bool, heating: bool) -> None:
        try:
            now_enabled, added = await overview.async_sync(
                self.hass, enabled, heating, self.data["overview_added"]
            )
        except Exception:  # noqa: BLE001 – die Übersicht darf die Steuerung nie stören
            _LOGGER.exception("Verknüpfung auf der Übersicht konnte nicht aktualisiert werden")
            return
        if (now_enabled, added) == (enabled, self.data["overview_added"]):
            return
        self.data["overview_added"] = added
        self.data["settings"]["overview_shortcut"] = now_enabled
        self._save()
        async_dispatcher_send(self.hass, SIGNAL_UPDATE)

    def _evaluate_room(self, room: dict[str, Any], now: datetime) -> dict[str, Any]:
        state = self.hass.states.get(room.get("climate", "")) if room.get("climate") else None
        available = state is not None and state.state not in (STATE_UNAVAILABLE, STATE_UNKNOWN)
        attrs = state.attributes if state else {}
        off_temp = float(attrs.get("min_temp", 5.0))
        window_open = self._window_open(room, now)
        after_until = None if window_open else self._window_after_until(room, now)
        desired = logic.desired_state(
            room,
            self.week_for(room["id"]),
            self.data["settings"],
            self.data["mode"],
            self.data["overrides"].get(room["id"]),
            window_open or after_until is not None,
            off_temp,
            now,
        )
        step = float(attrs.get("target_temp_step") or 0.5)
        temp = logic.round_step(desired["temp"], step)
        temp = max(off_temp, min(float(attrs.get("max_temp", 30.0)), temp))
        if available:
            self._apply(room, state, temp, now)
        plan = desired["plan"]
        return {
            "available": available,
            "current": attrs.get("current_temperature"),
            "target": attrs.get("temperature"),
            "hvac_action": attrs.get("hvac_action"),
            "desired": temp,
            "kind": desired["kind"],
            "level": desired["level"],
            "until": _iso(desired["until"]),
            "plan_level": plan["level"],
            "plan_until": _iso(plan["until"]),
            "below": [
                {
                    "kind": layer["kind"],
                    "temp": logic.round_step(layer["temp"], step),
                    "level": layer["level"],
                    "until": _iso(layer["until"]),
                }
                for layer in desired["below"]
            ],
            "window_open": window_open,
            "window_after_until": _iso(after_until),
            "window_pending": not window_open and after_until is None and self._any_window_on(room),
        }

    def _apply(self, room, state, temp: float, now: datetime) -> None:
        current = state.attributes.get("temperature")
        if current is not None and abs(float(current) - temp) < 0.05:
            self._sent[room["id"]] = (temp, now)
            return
        last = self._sent.get(room["id"])
        if last and abs(last[0] - temp) < 0.05 and now - last[1] < RESEND_AFTER:
            return
        context = Context()
        self._own_contexts.append(context.id)
        self._sent[room["id"]] = (temp, now)
        self._recent.setdefault(room["id"], []).append((temp, now))
        _LOGGER.debug("%s: setze %s °C", room.get("name"), temp)
        self.hass.async_create_task(self._set_temperature(room, temp, context))

    async def _set_temperature(self, room, temp: float, context: Context) -> None:
        try:
            await self.hass.services.async_call(
                "climate",
                "set_temperature",
                {"entity_id": room["climate"], "temperature": temp},
                context=context,
                blocking=True,
            )
        except Exception as err:  # noqa: BLE001
            _LOGGER.warning("%s: Temperatur setzen fehlgeschlagen: %s", room.get("name"), err)
            self.watcher.call_failed(room["id"], str(err) or type(err).__name__, dt_util.now())
        else:
            self.watcher.call_ok(room["id"])

    # -------------------------------------------------------------- Aktionen
    def level_ids(self) -> list[str]:
        return [l["id"] for l in self.data["levels"]]

    def get_plan(self, plan_id: str) -> dict[str, Any]:
        for plan in self.data["plans"]:
            if plan["id"] == plan_id:
                return plan
        raise KeyError(plan_id)

    def week_for(self, room_id: str, plan_id: str | None = None) -> dict[str, Any]:
        plan = self.get_plan(plan_id or self.data["active_plan"])
        room = next((r for r in self.data["rooms"] if r["id"] == room_id), None)
        if room and room.get("own_week") and room_id in plan["weeks"]:
            return plan["weeks"][room_id]
        return plan["week"]

    def _changed(self, resubscribe: bool = False) -> None:
        self._save()
        if resubscribe:
            self._resubscribe()
        self.async_evaluate()
        async_dispatcher_send(self.hass, SIGNAL_UPDATE)

    def get_room(self, room_id: str) -> dict[str, Any]:
        for room in self.data["rooms"]:
            if room["id"] == room_id:
                return room
        raise KeyError(room_id)

    def save_room(self, room: dict[str, Any]) -> dict[str, Any]:
        ids = self.level_ids()
        existing = next((r for r in self.data["rooms"] if r["id"] == room.get("id")), None)
        base = existing["levels"] if existing else (self.data["rooms"][0]["levels"] if self.data["rooms"] else logic.DEFAULT_LEVELS)
        given = room.get("levels") or {}
        clean = {
            "id": room.get("id") or uuid.uuid4().hex[:8],
            "name": str(room.get("name") or "Raum").strip()[:40],
            "climate": room["climate"],
            "windows": list(dict.fromkeys(room.get("windows", []))),
            "levels": {k: float(given.get(k, base.get(k, logic.level_temp({"levels": base}, k)))) for k in ids},
            "own_week": bool(room.get("own_week", existing.get("own_week", False) if existing else False)),
        }
        if existing:
            self.data["rooms"][self.data["rooms"].index(existing)] = clean
        else:
            self.data["rooms"].append(clean)
        for plan in self.data["plans"]:
            if clean["own_week"]:
                plan["weeks"].setdefault(clean["id"], json_copy(plan["week"]))
            else:
                plan["weeks"].pop(clean["id"], None)
        self._changed(resubscribe=True)
        return clean

    def save_week(self, plan_id: str, room_id: str | None, week: dict[str, Any]) -> None:
        plan = self.get_plan(plan_id)
        clean = logic.normalize_week(week, self.level_ids())
        if room_id:
            room = self.get_room(room_id)
            if not room.get("own_week"):
                raise ValueError("Dieser Raum nutzt den gemeinsamen Wochenplan")
            plan["weeks"][room_id] = clean
        else:
            plan["week"] = clean
        self._changed()

    def delete_room(self, room_id: str) -> None:
        self.data["rooms"] = [r for r in self.data["rooms"] if r["id"] != room_id]
        for plan in self.data["plans"]:
            plan["weeks"].pop(room_id, None)
        self.data["overrides"].pop(room_id, None)
        self._sent.pop(room_id, None)
        self._changed(resubscribe=True)

    # ---- Stufen
    def save_levels(self, levels: list[dict[str, Any]], replace: dict[str, str]) -> None:
        if not 1 <= len(levels) <= logic.MAX_LEVELS:
            raise ValueError(f"Es sind 1 bis {logic.MAX_LEVELS} Stufen möglich")
        old_ids = self.level_ids()
        new_levels = []
        names = set()
        for item in levels:
            name = str(item.get("name") or "").strip()[:20]
            if not name:
                raise ValueError("Jede Stufe braucht einen Namen")
            if name.lower() in names:
                raise ValueError(f"Den Namen „{name}“ gibt es doppelt")
            names.add(name.lower())
            color = item.get("color") if item.get("color") in logic.PALETTE else "grau"
            lid = item.get("id") if item.get("id") in old_ids else "s" + uuid.uuid4().hex[:6]
            new_levels.append({"id": lid, "name": name, "color": color})
        new_ids = [l["id"] for l in new_levels]
        removed = [i for i in old_ids if i not in new_ids]
        mapping = {}
        for rid in removed:
            target = replace.get(rid)
            if target not in new_ids:
                raise ValueError("Für jede gelöschte Stufe muss eine Ersatz-Stufe gewählt werden")
            mapping[rid] = target
        for plan in self.data["plans"]:
            plan["week"] = logic.replace_level(plan["week"], mapping, new_ids)
            for room_id, week in plan["weeks"].items():
                plan["weeks"][room_id] = logic.replace_level(week, mapping, new_ids)
        for room in self.data["rooms"]:
            temps = room["levels"]
            for lid in new_ids:
                if lid not in temps:
                    temps[lid] = logic.level_temp(room, "eco")
            for rid in removed:
                temps.pop(rid, None)
        self.data["levels"] = new_levels
        self._changed()

    # ---- Pläne
    def create_plan(self, name: str, copy_from: str | None) -> dict[str, Any]:
        name = name.strip()[:30]
        if not name:
            raise ValueError("Der Plan braucht einen Namen")
        if any(p["name"].lower() == name.lower() for p in self.data["plans"]):
            raise ValueError(f"Einen Plan „{name}“ gibt es schon")
        source = self.get_plan(copy_from) if copy_from else self.get_plan(self.data["active_plan"])
        plan = {"id": "p" + uuid.uuid4().hex[:6], "name": name, "week": json_copy(source["week"]), "weeks": json_copy(source["weeks"])}
        self.data["plans"].append(plan)
        self._changed()
        return plan

    def rename_plan(self, plan_id: str, name: str) -> None:
        name = name.strip()[:30]
        if not name:
            raise ValueError("Der Plan braucht einen Namen")
        if any(p["name"].lower() == name.lower() and p["id"] != plan_id for p in self.data["plans"]):
            raise ValueError(f"Einen Plan „{name}“ gibt es schon")
        self.get_plan(plan_id)["name"] = name
        self._changed()

    def delete_plan(self, plan_id: str) -> None:
        if plan_id == self.data["active_plan"]:
            raise ValueError("Der aktive Plan kann nicht gelöscht werden")
        self.get_plan(plan_id)
        self.data["plans"] = [p for p in self.data["plans"] if p["id"] != plan_id]
        self._changed()

    def activate_plan(self, plan_id: str) -> None:
        self.get_plan(plan_id)
        self.data["active_plan"] = plan_id
        self._changed()

    def set_mode(self, mode_type: str, until: datetime | None, temp: float | None = None, auto_end: bool = False) -> None:
        """auto_end: „Abwesend“ endet, sobald jemand nach Hause kommt (siehe presence.py)."""
        if mode_type not in logic.MODES:
            raise ValueError(mode_type)
        if mode_type == "plan":
            self.data["mode"] = {"type": "plan", "until": None}
        else:
            if until is not None and until <= dt_util.now():
                raise ValueError("Das Ende muss in der Zukunft liegen")
            if temp is None:
                temp = float(self.data["settings"]["away_temp"])
            self.data["settings"]["away_temp"] = float(temp)
            self.data["mode"] = {"type": "away", "until": _iso(until), "temp": float(temp)}
            if auto_end:
                self.data["mode"]["auto_end"] = True
        self._save()
        self.async_evaluate()
        async_dispatcher_send(self.hass, SIGNAL_UPDATE)

    def boost(self, room_id: str, minutes: int, temp: float) -> None:
        self.get_room(room_id)
        self.data["overrides"][room_id] = {
            "kind": "boost",
            "temp": float(temp),
            "until": _iso(dt_util.now() + timedelta(minutes=minutes)),
        }
        self._save()
        self.async_evaluate()
        async_dispatcher_send(self.hass, SIGNAL_UPDATE)

    def set_manual(
        self,
        room_id: str,
        temp: float,
        minutes: int | None = None,
        until: datetime | None = None,
        mode: str | None = None,
    ) -> None:
        """Temperatur von Hand (aus der Oberfläche).
        Ende: mode "next" = bis zum nächsten Planwechsel, "open" = bis auf Weiteres,
        sonst minutes oder until, ohne Angabe die Standard-Dauer aus den Einstellungen."""
        self.get_room(room_id)
        now = dt_util.now()
        if mode == "open":
            end = None
        elif mode == "next":
            end = logic.level_at(self.week_for(room_id), now)[1]
        elif until is not None:
            if until <= now:
                raise ValueError("Das Ende muss in der Zukunft liegen")
            end = until
        elif minutes:
            end = now + timedelta(minutes=minutes)
        else:
            end = now + timedelta(hours=float(self.data["settings"]["manual_hours"]))
        self.data["overrides"][room_id] = {"kind": "manual", "temp": float(temp), "until": _iso(end), "end_mode": mode or ("until" if until else "minutes" if minutes else "default")}
        self._changed()

    def resume(self, room_id: str) -> None:
        self.data["overrides"].pop(room_id, None)
        self._sent.pop(room_id, None)
        self._save()
        self.async_evaluate()
        async_dispatcher_send(self.hass, SIGNAL_UPDATE)

    def save_settings(self, settings: dict[str, Any]) -> None:
        for key in logic.DEFAULT_SETTINGS:
            if key in settings:
                self.data["settings"][key] = settings[key]
        self._save()
        self.async_evaluate()
        async_dispatcher_send(self.hass, SIGNAL_UPDATE)

    def snapshot(self) -> dict[str, Any]:
        return {
            "settings": self.data["settings"],
            "mode": self.data["mode"],
            "rooms": self.data["rooms"],
            "levels": self.data["levels"],
            # Für ältere, noch zwischengespeicherte Oberflächen: jede Raum-Woche aufgelöst mitschicken
            "plans": [
                {**plan, "weeks": {r["id"]: self.week_for(r["id"], plan["id"]) for r in self.data["rooms"]}}
                for plan in self.data["plans"]
            ],
            "active_plan": self.data["active_plan"],
            "palette": logic.PALETTE,
            "overrides": self.data["overrides"],
            "status": self.status,
            "problems": self.watcher.snapshot(),
            "notify_error": self.watcher.notify_error,
        }
