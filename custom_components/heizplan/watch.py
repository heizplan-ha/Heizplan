"""Warnungen in Home Assistant: Bedingungen sammeln, Glocke und Handy benachrichtigen."""

from __future__ import annotations

from datetime import datetime, timedelta
import logging
from typing import TYPE_CHECKING, Any

from homeassistant.components import persistent_notification
from homeassistant.const import STATE_ON, STATE_UNAVAILABLE, STATE_UNKNOWN
from homeassistant.core import HomeAssistant
from homeassistant.helpers import device_registry as dr, entity_registry as er
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util

from . import alerts

if TYPE_CHECKING:
    from .engine import HeizplanEngine

_LOGGER = logging.getLogger(__name__)

NOTIFICATION_ID = "heizplan_probleme"
PHONE_TAG = "heizplan"
BATTERY_CACHE = timedelta(minutes=10)
# Thermostat fehlt ganz in HA: erst nach dieser Zeit melden (beim Start laden Integrationen nacheinander)
MISSING_AFTER = timedelta(minutes=10)
ERROR_AFTER = timedelta(minutes=5)
CALL_ERROR_KEEP = timedelta(minutes=10)
# Nach dem Start gelten die zuletzt offenen Probleme weiter, bis die Geräte geladen sind
STARTUP_GRACE = timedelta(minutes=3)


def _num(value: Any) -> float | None:
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


class AlertWatcher:
    def __init__(self, hass: HomeAssistant, engine: HeizplanEngine) -> None:
        self.hass = hass
        self.engine = engine
        self.store: Store[dict[str, Any]] = Store(hass, 1, "heizplan.alerts")
        self.memory: dict[str, Any] = {"known": {}, "digest_day": None}
        self.active: dict[str, dict[str, Any]] = {}
        self.notify_error: str | None = None
        self._first: dict[str, datetime] = {}
        self._track: dict[str, tuple[float, datetime]] = {}
        self._battery_map: dict[str, list[str]] = {}
        self._battery_at: datetime | None = None
        self._battery_low: set[str] = set()
        self._room_errors: dict[str, str] = {}
        self._call_errors: dict[str, tuple[str, datetime]] = {}
        self._bell_key: str | None = None
        self._phone_dirty = False
        self._started = dt_util.now()

    async def async_load(self) -> None:
        stored = await self.store.async_load() or {}
        self.memory = {"known": stored.get("known", {}), "digest_day": stored.get("digest_day"), "active": stored.get("active", {})}
        self._started = dt_util.now()
        self._phone_dirty = bool(stored.get("phone_dirty"))

    def _save(self) -> None:
        self.store.async_delay_save(
            lambda: {**self.memory, "phone_dirty": self._phone_dirty}, 10
        )

    # ------------------------------------------------------------ Meldungen von außen
    def room_error(self, room_id: str, error: str | None) -> None:
        if error:
            self._room_errors[room_id] = error
        else:
            self._room_errors.pop(room_id, None)

    def call_failed(self, room_id: str, error: str, now: datetime) -> None:
        self._call_errors[room_id] = (error, now)

    def call_ok(self, room_id: str) -> None:
        self._call_errors.pop(room_id, None)

    def invalidate(self) -> None:
        """Räume/Geräte geändert: Akku-Zuordnung neu suchen."""
        self._battery_at = None

    # ------------------------------------------------------------ Bedingungen
    def _since(self, key: str, now: datetime) -> datetime:
        return self._first.setdefault(key, now)

    def _tracked(self, key: str, value: float, now: datetime, reset_on_rise: bool) -> datetime:
        """Seit wann eine Bedingung besteht; beginnt neu, wenn sich der Sollwert ändert."""
        old = self._track.get(key)
        if old is not None and abs(old[0] - value) < 0.05:
            return old[1]
        if old is not None and reset_on_rise and value < old[0]:
            self._track[key] = (value, old[1])
        else:
            self._track[key] = (value, now)
        return self._track[key][1]

    def _name(self, entity_id: str) -> str:
        state = self.hass.states.get(entity_id)
        return (state.attributes.get("friendly_name") if state else None) or entity_id

    def _batteries(self, now: datetime) -> dict[str, list[str]]:
        """Akku-Entitäten je überwachtem Gerät (Thermostate, Fenstersensoren)."""
        if self._battery_at and now - self._battery_at < BATTERY_CACHE:
            return self._battery_map
        ent_reg = er.async_get(self.hass)
        mapping: dict[str, list[str]] = {}
        for room in self.engine.data["rooms"]:
            for entity_id in [room.get("climate"), *room.get("windows", [])]:
                if not entity_id:
                    continue
                entry = ent_reg.async_get(entity_id)
                if not entry or not entry.device_id:
                    continue
                found = []
                for other in er.async_entries_for_device(ent_reg, entry.device_id):
                    dc = other.device_class or other.original_device_class
                    if dc == "battery" and other.domain in ("sensor", "binary_sensor"):
                        found.append(other.entity_id)
                mapping[entity_id] = sorted(found)
        self._battery_map = mapping
        self._battery_at = now
        return mapping

    def _device_name(self, entity_id: str) -> str:
        ent = er.async_get(self.hass).async_get(entity_id)
        if ent and ent.device_id:
            dev = dr.async_get(self.hass).async_get(ent.device_id)
            if dev:
                return dev.name_by_user or dev.name or self._name(entity_id)
        return self._name(entity_id)

    def collect(self, now: datetime) -> dict[str, dict[str, Any]]:
        conds: dict[str, dict[str, Any]] = {}
        settings = self.engine.data["settings"]
        status = self.engine.status

        def add(key: str, kind: str, since: datetime, text: str, room: dict | None, entity_id: str | None = None, **extra):
            conds[key] = {
                "kind": kind, "since": since, "text": text,
                "room_id": room["id"] if room else None, "entity_id": entity_id, **extra,
            }

        watched: list[tuple[str, dict]] = []
        for room in self.engine.data["rooms"]:
            name = room.get("name") or "Raum"
            climate = room.get("climate")
            st = status.get(room["id"], {})
            state = self.hass.states.get(climate) if climate else None
            watched.append((climate, room))
            watched.extend((w, room) for w in room.get("windows", []))

            # Heizplan selbst
            if state is None:
                key = f"error:missing:{room['id']}"
                add(key, "error", self._since(key, now), f"{name}: Thermostat {climate} gibt es in Home Assistant nicht (mehr).", room, climate, after=MISSING_AFTER)
            if room["id"] in self._room_errors:
                key = f"error:eval:{room['id']}"
                add(key, "error", self._since(key, now), f"{name}: Fehler in der Steuerung ({self._room_errors[room['id']]}).", room, after=ERROR_AFTER)
            call = self._call_errors.get(room["id"])
            if call and now - call[1] < CALL_ERROR_KEEP:
                key = f"error:call:{room['id']}"
                add(key, "error", self._since(key, now), f"{name}: Temperatur lässt sich nicht setzen ({call[0]}).", room, climate, after=ERROR_AFTER)

            if state is None or not st.get("available"):
                continue
            attrs = state.attributes
            desired = _num(st.get("desired"))
            target = _num(attrs.get("temperature"))
            current = _num(attrs.get("current_temperature"))
            off_temp = _num(attrs.get("min_temp")) or 5.0
            kind = st.get("kind")

            # Thermostat übernimmt die Vorgabe nicht
            key = f"target:{room['id']}"
            if desired is not None and target is not None and abs(desired - target) >= 0.05:
                since = self._tracked(key, desired, now, reset_on_rise=False)
                add(key, "target", since, f"{name}: Thermostat übernimmt {alerts.fmt_num(desired)} °C nicht (steht auf {alerts.fmt_num(target)} °C).", room, climate)
            else:
                self._track.pop(key, None)

            # Raum wird nicht warm
            key = f"cold:{room['id']}"
            delta = float(settings.get("alert_cold_delta", 2.0))
            if (
                desired is not None and current is not None and kind not in ("window", "away")
                and desired > off_temp + 0.4 and desired - current > delta
            ):
                since = self._tracked(key, desired, now, reset_on_rise=True)
                add(key, "cold", since, f"{name} wird nicht warm: {alerts.fmt_num(current)} °C statt {alerts.fmt_num(desired)} °C.", room, climate)
            else:
                self._track.pop(key, None)

            # Fenster lange offen, obwohl geheizt werden sollte
            below = st.get("below") or []
            should_heat = kind == "window" and below and below[0].get("kind") != "away" and float(below[0].get("temp", 0)) > off_temp + 0.4
            if should_heat:
                for window in room.get("windows", []):
                    ws = self.hass.states.get(window)
                    if ws and ws.state == STATE_ON:
                        add(f"window:{window}", "window", ws.last_changed, f"{self._name(window)} ist seit {{seit}} offen ({name} sollte heizen).", room, window)

        # Geräte: nicht erreichbar, Akku
        limit = float(settings.get("alert_battery", 10))
        batteries = self._batteries(now)
        seen_batteries: set[str] = set()
        for entity_id, room in watched:
            if not entity_id:
                continue
            state = self.hass.states.get(entity_id)
            if state is not None and state.state == STATE_UNAVAILABLE:
                add(f"offline:{entity_id}", "offline", state.last_changed, f"{self._name(entity_id)} ist seit {{seit}} nicht erreichbar.", room, entity_id)
            for battery in batteries.get(entity_id, []):
                if battery in seen_batteries:
                    continue
                seen_batteries.add(battery)
                bs = self.hass.states.get(battery)
                if bs is None or bs.state in (STATE_UNAVAILABLE, STATE_UNKNOWN):
                    continue
                key = f"battery:{battery}"
                if bs.domain == "binary_sensor":
                    low = bs.state == STATE_ON
                    text = f"{self._device_name(entity_id)}: Akku fast leer."
                else:
                    level = _num(bs.state)
                    if level is None:
                        continue
                    low = alerts.battery_low(level, battery in self._battery_low, limit)
                    text = f"{self._device_name(entity_id)}: Akku bei {level:.0f} %."
                if low:
                    self._battery_low.add(battery)
                    add(key, "battery", now, text, room, entity_id)
                else:
                    self._battery_low.discard(battery)

        for key in list(self._first):
            if key not in conds:
                del self._first[key]
        return conds

    # ------------------------------------------------------------ Auswerten und senden
    def update(self, now: datetime) -> bool:
        """Gibt True zurück, wenn sich die Liste der aktiven Probleme geändert hat."""
        settings = self.engine.data["settings"]
        conds = self.collect(now)
        prev = self.memory.get("active") or {}
        for key, cond in conds.items():
            # Bestand das Problem schon (auch vor einem Neustart), zählt der frühere Beginn
            before = alerts.parse_iso(prev.get(key, {}).get("since"))
            if before and before < cond["since"]:
                cond["since"] = before
            cond["text"] = cond["text"].replace("{seit}", alerts.fmt_clock(dt_util.as_local(cond["since"]), now))
        active = alerts.active_problems(conds, settings, now)
        if now - self._started < STARTUP_GRACE:
            for key, old in prev.items():
                if key not in active and old.get("kind") in alerts.KIND_LABEL:
                    active[key] = {**old, "since": alerts.parse_iso(old.get("since")) or now}
        result = alerts.plan_pushes(active, self.memory, settings, now)
        memory = {
            **result["memory"],
            "active": {
                k: {"kind": p["kind"], "text": p["text"], "room_id": p.get("room_id"), "entity_id": p.get("entity_id"), "since": p["since"].isoformat()}
                for k, p in active.items()
            },
        }
        if memory != self.memory:
            self.memory = memory
            self._save()

        bell_key = "\n".join(f"{k}|{v['text']}" for k, v in sorted(active.items()))
        changed = bell_key != self._bell_key
        if changed:
            self._bell_key = bell_key
            self._update_bell(active, now)

        if result["push"]:
            problems = [active[k] for k in result["push"]]
            title, text = alerts.message(problems, result["digest"])
            self._push(title, text)
        elif not active and self._phone_dirty:
            self._clear_phone()

        self.active = active
        return changed

    def _update_bell(self, active: dict[str, dict[str, Any]], now: datetime) -> None:
        if not active:
            persistent_notification.async_dismiss(self.hass, NOTIFICATION_ID)
            return
        lines = [f"- **{alerts.KIND_LABEL[p['kind']]}:** {p['text']}" for p in sorted(active.values(), key=lambda p: alerts.KINDS.index(p["kind"]))]
        persistent_notification.async_create(
            self.hass,
            "\n".join(lines) + "\n\n[Zur Seite Heizung](/heizung)",
            title="Heizung: " + (alerts.KIND_LABEL[next(iter(active.values()))["kind"]] if len(active) == 1 else f"{len(active)} Probleme"),
            notification_id=NOTIFICATION_ID,
        )

    def _service(self) -> str:
        svc = str(self.engine.data["settings"].get("notify_service") or "").strip()
        return svc.removeprefix("notify.")

    def _push(self, title: str, text: str, service: str | None = None) -> None:
        svc = service if service is not None else self._service()
        if not svc:
            return
        self._phone_dirty = True
        self._save()
        self.hass.async_create_task(self._send(svc, {"title": title, "message": text, "data": self._phone_data()}))

    def phone_ready(self) -> bool:
        """Handy gewählt und der Dienst geladen (beim Start kommt er teils später)."""
        svc = self._service()
        return bool(svc) and self.hass.services.has_service("notify", svc)

    def send_phone(self, title: str, text: str, tag: str, **data: Any) -> None:
        """Einzelne Nachricht außerhalb der Warnungen."""
        svc = self._service()
        if svc:
            self.hass.async_create_task(self._send(svc, {"title": title, "message": text, "data": {**self._phone_data(tag), **data}}))

    def _phone_data(self, tag: str = PHONE_TAG) -> dict[str, Any]:
        return {"tag": tag, "group": "heizplan", "channel": "Heizung", "clickAction": "/heizung", "url": "/heizung"}

    def _clear_phone(self) -> None:
        self._phone_dirty = False
        self._save()
        self.clear_phone(PHONE_TAG)

    def clear_phone(self, tag: str) -> None:
        svc = self._service()
        if svc.startswith("mobile_app_"):
            self.hass.async_create_task(self._send(svc, {"message": "clear_notification", "data": {"tag": tag}}))

    async def _send(self, service: str, data: dict[str, Any]) -> None:
        try:
            if not self.hass.services.has_service("notify", service):
                raise ValueError(f"Den Dienst notify.{service} gibt es nicht")
            await self.hass.services.async_call("notify", service, data, blocking=True)
        except Exception as err:  # noqa: BLE001 – Warnungen dürfen die Steuerung nie stören
            _LOGGER.warning("Heizplan-Warnung über notify.%s fehlgeschlagen: %s", service, err)
            self.notify_error = str(err)
        else:
            self.notify_error = None

    async def async_test(self, service: str) -> None:
        svc = service.strip().removeprefix("notify.")
        if not svc:
            raise ValueError("Bitte zuerst ein Handy auswählen")
        if not self.hass.services.has_service("notify", svc):
            raise ValueError(f"Den Dienst notify.{svc} gibt es nicht")
        await self.hass.services.async_call(
            "notify", svc,
            {"title": "Heizung: Testnachricht", "message": "So kommen Warnungen von Heizplan auf diesem Gerät an.", "data": self._phone_data()},
            blocking=True,
        )

    def services(self) -> list[dict[str, str]]:
        names = sorted(self.hass.services.async_services_for_domain("notify"))
        out = []
        for name in names:
            if name in ("send_message", "persistent_notification"):
                continue
            label = name
            if name.startswith("mobile_app_"):
                label = "Handy: " + name.removeprefix("mobile_app_").replace("_", " ").title()
            out.append({"service": name, "label": label})
        return out

    def snapshot(self) -> list[dict[str, Any]]:
        return [
            {
                "key": key, "kind": p["kind"], "label": alerts.KIND_LABEL[p["kind"]], "text": p["text"],
                "room_id": p.get("room_id"), "entity_id": p.get("entity_id"), "since": p["since"].isoformat(),
            }
            for key, p in sorted(self.active.items(), key=lambda kv: alerts.KINDS.index(kv[1]["kind"]))
        ]
