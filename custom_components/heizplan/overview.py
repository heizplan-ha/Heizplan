"""Verknüpfung „Heizung“ auf der Übersicht von Home Assistant, mit Flamme und Farbe, solange geheizt wird.

Die Übersicht liest ihre Verknüpfungen aus den System-Daten „home“ der Oberfläche. Heizplan pflegt darin
nur den eigenen Eintrag, alles andere bleibt unangetastet. Ältere Versionen ohne diese Daten: nichts tun.
"""

from __future__ import annotations

from typing import Any

from homeassistant.core import HomeAssistant

from .const import PANEL_URL

KEY = "home"
PATH = f"/{PANEL_URL}"


def shortcut(heating: bool) -> dict[str, str]:
    return {
        "type": "custom",
        "path": PATH,
        "label": "Heizung heizt" if heating else "Heizung",
        "icon": "mdi:fire" if heating else "mdi:radiator",
        "color": "deep-orange" if heating else "blue-grey",
    }


def merge(
    home: dict[str, Any], enabled: bool, heating: bool, added: bool
) -> tuple[dict[str, Any], bool, bool]:
    """Neue System-Daten sowie „eingeschaltet“ und „schon angelegt“.

    Wer die Verknüpfung in Home Assistant selbst entfernt, schaltet sie damit ab.
    """
    shortcuts = list(home.get("shortcuts") or [])
    index = next((i for i, s in enumerate(shortcuts) if s.get("path") == PATH), None)
    if enabled and index is None and added:
        return home, False, False
    if enabled:
        if index is None:
            shortcuts.insert(0, shortcut(heating))
        else:
            shortcuts[index] = shortcut(heating)
    elif index is not None:
        del shortcuts[index]
    else:
        return home, False, False
    return {**home, "shortcuts": shortcuts}, enabled, enabled


async def async_sync(hass: HomeAssistant, enabled: bool, heating: bool, added: bool) -> tuple[bool, bool]:
    try:
        from homeassistant.components.frontend.storage import async_system_store
    except ImportError:
        return enabled, added
    store = await async_system_store(hass)
    home = store.data.get(KEY) or {}
    new, enabled, added = merge(home, enabled, heating, added)
    if new != home:
        await store.async_set_item(KEY, new)
    return enabled, added
