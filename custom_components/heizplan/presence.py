"""Länger weg: fragt per Handy-Nachricht, ob „Abwesend“ starten soll."""

from __future__ import annotations

from datetime import datetime
import logging
from typing import TYPE_CHECKING, Any

from homeassistant.const import STATE_HOME, STATE_UNAVAILABLE, STATE_UNKNOWN
from homeassistant.core import Event, HomeAssistant, callback
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util

from . import alerts, logic

if TYPE_CHECKING:
    from .engine import HeizplanEngine

_LOGGER = logging.getLogger(__name__)

PHONE_TAG = "heizplan_abwesend"
EVENT_ACTION = "mobile_app_notification_action"
ACTION_START = "HEIZPLAN_ABWESEND_START"
ACTION_IGNORE = "HEIZPLAN_ABWESEND_NEIN"


class PresenceWatcher:
    def __init__(self, hass: HomeAssistant, engine: HeizplanEngine) -> None:
        self.hass = hass
        self.engine = engine
        self.store: Store[dict[str, Any]] = Store(hass, 1, "heizplan.presence")
        self.memory: dict[str, Any] = {}
        self._unsub = None

    async def async_load(self) -> None:
        self.memory = await self.store.async_load() or {}

    def start(self) -> None:
        self._unsub = self.hass.bus.async_listen(EVENT_ACTION, self._on_action)

    async def async_stop(self) -> None:
        if self._unsub:
            self._unsub()
            self._unsub = None
        await self.store.async_save(self.memory)

    def _remember(self, memory: dict[str, Any]) -> None:
        if memory != self.memory:
            self.memory = memory
            self.store.async_delay_save(lambda: self.memory, 5)

    def _presence(self) -> tuple[bool | None, datetime | None]:
        """(jemand zu Hause?, seit wann alle weg sind). None = lässt sich nicht sagen.

        Es zählen nur Personen, denen in Home Assistant ein Gerät zur Ortung zugeordnet ist."""
        persons = [s for s in self.hass.states.async_all("person") if s.attributes.get("device_trackers")]
        if any(s.state == STATE_HOME for s in persons):
            return True, None
        if not persons or any(s.state in (STATE_UNKNOWN, STATE_UNAVAILABLE) for s in persons):
            return None, None
        return False, max(s.last_changed for s in persons)

    def update(self, now: datetime) -> None:
        settings = self.engine.data["settings"]
        watcher = self.engine.watcher
        home, left_at = self._presence()
        if home and self.engine.data["mode"].get("auto_end"):
            _LOGGER.info("Jemand ist zu Hause: Abwesend endet, es gilt wieder der Plan")
            self.engine.set_mode("plan", None)  # wertet neu aus und ruft update() dabei erneut auf
            return
        memory, action = logic.away_hint_step(
            self.memory,
            home,
            left_at,
            self.engine.data["mode"].get("type") == "away",
            settings,
            watcher.phone_ready() and not alerts.in_quiet(now, settings),
            now,
        )
        self._remember(memory)
        if action == "ask":
            since = alerts.fmt_clock(dt_util.as_local(datetime.fromisoformat(memory["since"])), now)
            watcher.send_phone(
                "Heizung: Länger weg?",
                f"Seit {since} ist niemand zu Hause, geheizt wird weiter nach Plan. Alle Räume auf {self._temp(settings['away_temp'])} °C stellen?",
                PHONE_TAG,
                actions=[
                    {"action": ACTION_START, "title": "Abwesend starten"},
                    {"action": ACTION_IGNORE, "title": "Weiter nach Plan"},
                ],
            )
        elif action == "clear":
            watcher.clear_phone(PHONE_TAG)

    @staticmethod
    def _temp(value: float) -> str:
        return f"{float(value):g}".replace(".", ",")

    @callback
    def _on_action(self, event: Event) -> None:
        action = event.data.get("action")
        if action == ACTION_IGNORE:
            self._remember({**self.memory, "shown": None})
        elif action == ACTION_START:
            # Vor dem Umschalten merken, sonst räumt update() die Bestätigung gleich wieder weg
            self._remember({**self.memory, "shown": "started"})
            if self.engine.data["mode"].get("type") != "away":
                self.engine.set_mode("away", None, auto_end=True)
                _LOGGER.info("Abwesend über die Handy-Nachricht gestartet")
            mode = self.engine.data["mode"]
            if mode.get("type") != "away":
                title = "Heizung: weiter nach Plan"
                text = "Laut Home Assistant ist schon jemand zu Hause, deshalb startet Abwesend nicht."
            else:
                title = "Heizung: Abwesend läuft"
                text = f"Alle Räume auf {self._temp(mode['temp'])} °C"
                if mode.get("auto_end"):
                    text += ", bis jemand nach Hause kommt. Dann gilt wieder der Plan."
                else:
                    text += ". Abwesend war schon gestartet."
            self.engine.watcher.send_phone(title, text, PHONE_TAG)
