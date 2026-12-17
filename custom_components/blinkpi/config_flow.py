"""Config flow for the BlinkPi proxy integration."""
from __future__ import annotations

import logging
from typing import Any

import aiohttp
import voluptuous as vol

from homeassistant import config_entries
from homeassistant.core import HomeAssistant
from homeassistant.helpers.aiohttp_client import async_get_clientsession

from .const import CONF_TOKEN, CONF_URL, DEFAULT_URL, DOMAIN

_LOGGER = logging.getLogger(__name__)

SCHEMA = vol.Schema(
    {
        vol.Required(CONF_URL, default=DEFAULT_URL): str,
        vol.Required(CONF_TOKEN): str,
    }
)


class BlinkPiConfigFlow(config_entries.ConfigFlow, domain=DOMAIN):
    """Ask for the BlinkPi base URL and the path token for the proxy views."""

    VERSION = 1

    async def async_step_user(self, user_input: dict[str, Any] | None = None):
        errors: dict[str, str] = {}
        if user_input is not None:
            url = str(user_input[CONF_URL]).strip().rstrip("/")
            token = str(user_input[CONF_TOKEN]).strip()
            if not url.startswith(("http://", "https://")):
                errors[CONF_URL] = "invalid_url"
            elif not token:
                errors[CONF_TOKEN] = "invalid_token"
            else:
                session = async_get_clientsession(self.hass)
                try:
                    async with session.get(f"{url}/api/clips", timeout=aiohttp.ClientTimeout(total=8)) as r:
                        if r.status != 200:
                            errors[CONF_URL] = "cannot_connect"
                except Exception:  # noqa: BLE001
                    errors[CONF_URL] = "cannot_connect"
            if not errors:
                return self.async_create_entry(title=f"BlinkPi ({url})", data={"url": url, "token": token})
        return self.async_show_form(
            step_id="user",
            data_schema=self.add_suggested_values_to_schema(SCHEMA, user_input or {}),
            errors=errors,
        )
