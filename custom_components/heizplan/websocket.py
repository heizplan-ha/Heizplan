"""WebSocket-Befehle für die Seite „Heizung“."""

from __future__ import annotations

from typing import Any

import voluptuous as vol

from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers.dispatcher import async_dispatcher_connect
from homeassistant.util import dt as dt_util

from . import alerts, logic
from .const import DOMAIN, SIGNAL_UPDATE

TEMP = vol.All(vol.Coerce(float), vol.Range(min=5, max=30))
HHMM = vol.Match(r"^([01]\d|2[0-3]):[0-5]\d$")
MINUTES = vol.All(vol.Coerce(int), vol.Range(min=1, max=24 * 60))

BLOCK = vol.Schema({vol.Required("start"): str, vol.Required("level"): str})
WEEK = {vol.Required(d): [BLOCK] for d in logic.DAYS}
ROOM = vol.Schema(
    {
        vol.Optional("id"): vol.Any(None, str),
        vol.Required("name"): str,
        vol.Required("climate"): cv.entity_domain("climate"),
        vol.Optional("windows", default=[]): [cv.entity_domain("binary_sensor")],
        vol.Optional("levels"): {str: TEMP},
        vol.Optional("own_week"): bool,
    },
    extra=vol.REMOVE_EXTRA,
)


def _engine(hass: HomeAssistant):
    return hass.data[DOMAIN]


def _state(hass: HomeAssistant) -> dict[str, Any]:
    engine = _engine(hass)
    snap = engine.snapshot()
    snap["version"] = hass.data.get(f"{DOMAIN}_version", "?")
    snap["now"] = dt_util.now().isoformat()
    return snap


@callback
def async_register(hass: HomeAssistant) -> None:
    for handler in (
        ws_subscribe,
        ws_save_room,
        ws_delete_room,
        ws_set_mode,
        ws_boost,
        ws_resume,
        ws_settings,
        ws_save_week,
        ws_save_levels,
        ws_plan_create,
        ws_plan_rename,
        ws_plan_delete,
        ws_plan_activate,
        ws_manual,
        ws_alert_services,
        ws_alert_test,
    ):
        websocket_api.async_register_command(hass, handler)


@websocket_api.websocket_command({vol.Required("type"): "heizplan/subscribe"})
@callback
def ws_subscribe(hass, connection, msg):
    @callback
    def forward() -> None:
        connection.send_message(websocket_api.event_message(msg["id"], _state(hass)))

    connection.subscriptions[msg["id"]] = async_dispatcher_connect(hass, SIGNAL_UPDATE, forward)
    connection.send_result(msg["id"])
    forward()


def _guard(connection, msg, func):
    try:
        result = func()
    except (ValueError, KeyError) as err:
        connection.send_error(msg["id"], "invalid", str(err))
        return
    connection.send_result(msg["id"], result)


@websocket_api.websocket_command({vol.Required("type"): "heizplan/room/save", vol.Required("room"): ROOM})
@websocket_api.require_admin
@callback
def ws_save_room(hass, connection, msg):
    _guard(connection, msg, lambda: _engine(hass).save_room(msg["room"]))


@websocket_api.websocket_command({vol.Required("type"): "heizplan/room/delete", vol.Required("room_id"): str})
@websocket_api.require_admin
@callback
def ws_delete_room(hass, connection, msg):
    _guard(connection, msg, lambda: _engine(hass).delete_room(msg["room_id"]))


@websocket_api.websocket_command(
    {
        vol.Required("type"): "heizplan/mode",
        vol.Required("mode"): vol.In(logic.MODES),
        vol.Optional("until"): vol.Any(None, str),
        vol.Optional("temp"): TEMP,
        vol.Optional("auto_end", default=False): bool,
    }
)
@callback
def ws_set_mode(hass, connection, msg):
    def run():
        until = None
        if msg.get("until"):
            until = dt_util.parse_datetime(msg["until"])
            if until is None:
                raise ValueError("Ungültiges Datum")
            if until.tzinfo is None:
                until = until.replace(tzinfo=dt_util.get_default_time_zone())
        _engine(hass).set_mode(msg["mode"], until, msg.get("temp"), msg["auto_end"])

    _guard(connection, msg, run)


@websocket_api.websocket_command(
    {
        vol.Required("type"): "heizplan/boost",
        vol.Required("room_id"): str,
        vol.Required("minutes"): vol.All(vol.Coerce(int), vol.Range(min=15, max=24 * 60)),
        vol.Required("temp"): TEMP,
    }
)
@callback
def ws_boost(hass, connection, msg):
    _guard(connection, msg, lambda: _engine(hass).boost(msg["room_id"], msg["minutes"], msg["temp"]))


@websocket_api.websocket_command({vol.Required("type"): "heizplan/resume", vol.Required("room_id"): str})
@callback
def ws_resume(hass, connection, msg):
    _guard(connection, msg, lambda: _engine(hass).resume(msg["room_id"]))


@websocket_api.websocket_command(
    {
        vol.Required("type"): "heizplan/settings",
        vol.Required("settings"): {
            vol.Optional("away_temp"): TEMP,
            vol.Optional("manual_hours"): vol.All(vol.Coerce(float), vol.Range(min=0.25, max=24)),
            vol.Optional("window_delay"): vol.All(vol.Coerce(int), vol.Range(min=0, max=1800)),
            vol.Optional("window_after_min"): vol.All(vol.Coerce(int), vol.Range(min=0, max=60)),
            vol.Optional("notify_service"): vol.All(str, vol.Length(max=100)),
            vol.Optional("alerts_off"): [vol.In(alerts.KINDS)],
            vol.Optional("alert_battery"): vol.All(vol.Coerce(int), vol.Range(min=1, max=50)),
            vol.Optional("alert_offline_min"): MINUTES,
            vol.Optional("alert_window_min"): MINUTES,
            vol.Optional("alert_cold_delta"): vol.All(vol.Coerce(float), vol.Range(min=0.5, max=10)),
            vol.Optional("alert_cold_min"): MINUTES,
            vol.Optional("alert_target_min"): MINUTES,
            vol.Optional("quiet_start"): HHMM,
            vol.Optional("quiet_end"): HHMM,
            vol.Optional("away_hint"): bool,
            vol.Optional("overview_shortcut"): bool,
            vol.Optional("away_hint_hours"): vol.All(vol.Coerce(int), vol.Range(min=2, max=72)),
        },
    }
)
@websocket_api.require_admin
@callback
def ws_settings(hass, connection, msg):
    _guard(connection, msg, lambda: _engine(hass).save_settings(msg["settings"]))


@websocket_api.websocket_command(
    {vol.Required("type"): "heizplan/week/save", vol.Required("plan_id"): str, vol.Optional("room_id"): vol.Any(None, str), vol.Required("week"): WEEK}
)
@websocket_api.require_admin
@callback
def ws_save_week(hass, connection, msg):
    _guard(connection, msg, lambda: _engine(hass).save_week(msg["plan_id"], msg.get("room_id"), msg["week"]))


@websocket_api.websocket_command(
    {
        vol.Required("type"): "heizplan/levels/save",
        vol.Required("levels"): [
            vol.Schema({vol.Optional("id"): vol.Any(None, str), vol.Required("name"): str, vol.Required("color"): str})
        ],
        vol.Optional("replace", default={}): {str: str},
    }
)
@websocket_api.require_admin
@callback
def ws_save_levels(hass, connection, msg):
    _guard(connection, msg, lambda: _engine(hass).save_levels(msg["levels"], msg["replace"]))


@websocket_api.websocket_command(
    {vol.Required("type"): "heizplan/plan/create", vol.Required("name"): str, vol.Optional("copy_from"): vol.Any(None, str)}
)
@websocket_api.require_admin
@callback
def ws_plan_create(hass, connection, msg):
    _guard(connection, msg, lambda: _engine(hass).create_plan(msg["name"], msg.get("copy_from")))


@websocket_api.websocket_command({vol.Required("type"): "heizplan/plan/rename", vol.Required("plan_id"): str, vol.Required("name"): str})
@websocket_api.require_admin
@callback
def ws_plan_rename(hass, connection, msg):
    _guard(connection, msg, lambda: _engine(hass).rename_plan(msg["plan_id"], msg["name"]))


@websocket_api.websocket_command({vol.Required("type"): "heizplan/plan/delete", vol.Required("plan_id"): str})
@websocket_api.require_admin
@callback
def ws_plan_delete(hass, connection, msg):
    _guard(connection, msg, lambda: _engine(hass).delete_plan(msg["plan_id"]))


@websocket_api.websocket_command({vol.Required("type"): "heizplan/plan/activate", vol.Required("plan_id"): str})
@callback
def ws_plan_activate(hass, connection, msg):
    _guard(connection, msg, lambda: _engine(hass).activate_plan(msg["plan_id"]))


@websocket_api.websocket_command(
    {
        vol.Required("type"): "heizplan/manual",
        vol.Required("room_id"): str,
        vol.Required("temp"): TEMP,
        vol.Optional("minutes"): vol.All(vol.Coerce(int), vol.Range(min=15, max=14 * 24 * 60)),
        vol.Optional("until"): str,
        vol.Optional("mode"): vol.In(["next", "open"]),
    }
)
@callback
def ws_manual(hass, connection, msg):
    def run():
        until = None
        if msg.get("until"):
            until = dt_util.parse_datetime(msg["until"])
            if until is None:
                raise ValueError("Ungültige Uhrzeit")
        _engine(hass).set_manual(msg["room_id"], msg["temp"], msg.get("minutes"), until, msg.get("mode"))

    _guard(connection, msg, run)


@websocket_api.websocket_command({vol.Required("type"): "heizplan/alerts/services"})
@websocket_api.require_admin
@callback
def ws_alert_services(hass, connection, msg):
    _guard(connection, msg, lambda: _engine(hass).watcher.services())


@websocket_api.websocket_command({vol.Required("type"): "heizplan/alerts/test", vol.Required("service"): str})
@websocket_api.require_admin
@websocket_api.async_response
async def ws_alert_test(hass, connection, msg):
    try:
        await _engine(hass).watcher.async_test(msg["service"])
    except Exception as err:  # noqa: BLE001
        connection.send_error(msg["id"], "invalid", str(err) or type(err).__name__)
        return
    connection.send_result(msg["id"])
