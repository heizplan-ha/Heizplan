"""Steuerung: entscheidet pro Raum die Zieltemperatur und setzt sie am Thermostat."""

from __future__ import annotations

from collections import deque
from datetime import datetime, timedelta
import logging
from typing import Any
import uuid

from homeassistant.const import STATE_ON, STATE_UNAVAILABLE, STATE_UNKNOWN
from homeassistant.core import Context, Event, EventStateChangedData, HomeAssistant, callback
from homeassistant.helpers.dispatcher import async_dispatcher_send
from homeassistant.helpers.event import (
    async_call_later,
    async_track_state_change_event,
    async_track_time_interval,
)
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util

from . import logic
from .const import SIGNAL_UPDATE, STORAGE_KEY, STORAGE_VERSION, TICK_SECONDS

_LOGGER = logging.getLogger(__name__)

RESEND_AFTER = timedelta(minutes=5)


def _iso(value: datetime | None) -> str | None:
    return value.isoformat() if value else None


class HeizplanEngine:
    def __init__(self, hass: HomeAssistant) -> None:
        self.hass = hass
        self.store: Store[dict[str, Any]] = Store(hass, STORAGE_VERSION, STORAGE_KEY)
        self.data: dict[str, Any] = {}
        self.status: dict[str, dict[str, Any]] = {}
        self._sent: dict[str, tuple[float, datetime]] = {}
        self._own_contexts: deque[str] = deque(maxlen=100)
        self._unsub_state = None
        self._unsub_tick = None
        self._pending_calls: list = []

    # ------------------------------------------------------------------ Laden
    async def async_load(self) -> None:
        stored = await self.store.async_load() or {}
        settings = dict(logic.DEFAULT_SETTINGS)
        settings.update(stored.get("settings", {}))
        self.data = {
            "settings": settings,
            "rooms": stored.get("rooms", []),
            "mode": logic.normalize_mode(stored.get("mode"), settings),
            "overrides": stored.get("overrides", {}),
        }

    def _save(self) -> None:
        self.store.async_delay_save(lambda: self.data, 1)

    async def async_start(self) -> None:
        self._resubscribe()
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
        await self.store.async_save(self.data)

    # ---------------------------------------------------------- Abonnements
    def _resubscribe(self) -> None:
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
        self.async_evaluate()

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
        sent = self._sent.get(room["id"])
        if sent and abs(sent[0] - float(new_t)) < 0.05:
            return
        status = self.status.get(room["id"], {})
        if status.get("kind") in ("window", "away"):
            # Diese Zustände haben Vorrang, die Steuerung stellt gleich zurück.
            return
        now = dt_util.now()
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
            new_status[room["id"]] = self._evaluate_room(room, now)
        if new_status != self.status:
            self.status = new_status
            async_dispatcher_send(self.hass, SIGNAL_UPDATE)

    def _evaluate_room(self, room: dict[str, Any], now: datetime) -> dict[str, Any]:
        state = self.hass.states.get(room.get("climate", "")) if room.get("climate") else None
        available = state is not None and state.state not in (STATE_UNAVAILABLE, STATE_UNKNOWN)
        attrs = state.attributes if state else {}
        off_temp = float(attrs.get("min_temp", 5.0))
        window_open = self._window_open(room, now)
        desired = logic.desired_state(
            room,
            self.data["settings"],
            self.data["mode"],
            self.data["overrides"].get(room["id"]),
            window_open,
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
            "window_pending": not window_open and self._any_window_on(room),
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
        _LOGGER.debug("%s: setze %s °C", room.get("name"), temp)
        self.hass.async_create_task(
            self.hass.services.async_call(
                "climate",
                "set_temperature",
                {"entity_id": room["climate"], "temperature": temp},
                context=context,
                blocking=False,
            )
        )

    # -------------------------------------------------------------- Aktionen
    def get_room(self, room_id: str) -> dict[str, Any]:
        for room in self.data["rooms"]:
            if room["id"] == room_id:
                return room
        raise KeyError(room_id)

    def save_room(self, room: dict[str, Any]) -> dict[str, Any]:
        clean = {
            "id": room.get("id") or uuid.uuid4().hex[:8],
            "name": str(room.get("name") or "Raum").strip()[:40],
            "climate": room["climate"],
            "windows": list(dict.fromkeys(room.get("windows", []))),
            "levels": {k: float(room["levels"][k]) for k in logic.LEVELS},
            "week": logic.normalize_week(room["week"]) if room.get("week") else logic.default_week(),
        }
        for i, existing in enumerate(self.data["rooms"]):
            if existing["id"] == clean["id"]:
                self.data["rooms"][i] = clean
                break
        else:
            self.data["rooms"].append(clean)
        self._save()
        self._resubscribe()
        self.async_evaluate()
        async_dispatcher_send(self.hass, SIGNAL_UPDATE)
        return clean

    def delete_room(self, room_id: str) -> None:
        self.data["rooms"] = [r for r in self.data["rooms"] if r["id"] != room_id]
        self.data["overrides"].pop(room_id, None)
        self._sent.pop(room_id, None)
        self._save()
        self._resubscribe()
        self.async_evaluate()
        async_dispatcher_send(self.hass, SIGNAL_UPDATE)

    def set_mode(self, mode_type: str, until: datetime | None, temp: float | None = None) -> None:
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
            "overrides": self.data["overrides"],
            "status": self.status,
        }
