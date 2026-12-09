"""Heizplan: Wochenpläne mit Stufen, Modi, Boost und Fenster-offen für Thermostate."""

from __future__ import annotations

import json
from pathlib import Path

from homeassistant.components import frontend, panel_custom
from homeassistant.components.http import StaticPathConfig
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant

from . import websocket
from .const import DOMAIN, PANEL_COMPONENT, PANEL_URL, STATIC_URL
from .engine import HeizplanEngine

FRONTEND_DIR = Path(__file__).parent / "frontend"


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    manifest = await hass.async_add_executor_job(
        lambda: json.loads((Path(__file__).parent / "manifest.json").read_text(encoding="utf-8"))
    )
    version = manifest.get("version", "?")
    hass.data[f"{DOMAIN}_version"] = version

    engine = HeizplanEngine(hass)
    await engine.async_load()
    hass.data[DOMAIN] = engine

    if not hass.data.get(f"{DOMAIN}_registered"):
        await hass.http.async_register_static_paths(
            [StaticPathConfig(STATIC_URL, str(FRONTEND_DIR), cache_headers=False)]
        )
        websocket.async_register(hass)
        hass.data[f"{DOMAIN}_registered"] = True

    await panel_custom.async_register_panel(
        hass,
        frontend_url_path=PANEL_URL,
        webcomponent_name=PANEL_COMPONENT,
        sidebar_title="Heizung",
        sidebar_icon="mdi:radiator",
        module_url=f"{STATIC_URL}/heizplan-panel.js?v={version}",
        require_admin=False,
        config={},
    )
    await engine.async_start()
    return True


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    frontend.async_remove_panel(hass, PANEL_URL)
    engine: HeizplanEngine | None = hass.data.pop(DOMAIN, None)
    if engine:
        await engine.async_stop()
    return True
