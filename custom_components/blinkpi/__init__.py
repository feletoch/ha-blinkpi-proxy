"""BlinkPi proxy: lets a Lovelace card reach the BlinkPi clip API through Home Assistant."""
from __future__ import annotations

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant

from .const import CONF_FRIGATE_URL, CONF_TOKEN, CONF_URL, DEFAULT_FRIGATE_URL, DOMAIN
from .views import BlinkPiViews


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Register the proxy views and the card JS for this entry."""
    views = BlinkPiViews(
        hass,
        entry.data[CONF_URL],
        entry.data[CONF_TOKEN],
        entry.data.get(CONF_FRIGATE_URL, DEFAULT_FRIGATE_URL),
    )
    views.register()
    hass.data.setdefault(DOMAIN, {})[entry.entry_id] = views
    return True


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Views stay registered until the next restart; the entry data is dropped."""
    hass.data.get(DOMAIN, {}).pop(entry.entry_id, None)
    return True
