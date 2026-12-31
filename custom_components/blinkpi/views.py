"""HTTP views that proxy the BlinkPi clip API through Home Assistant.

Same-origin under /api/blinkpi/<token>/... so a dashboard card can use it from
hass.example.com (https) and from the LAN address alike. The token is a random
path segment generated when the config entry is created; the views are readable
without HA auth, exactly like the Frigate integration's notification proxy.
"""
from __future__ import annotations

import logging
from pathlib import Path
from urllib.parse import quote

import aiohttp
from aiohttp import web

from homeassistant.components.http import HomeAssistantView
from homeassistant.core import HomeAssistant
from homeassistant.helpers.aiohttp_client import async_get_clientsession

from .ranges import frigate_range_url

_LOGGER = logging.getLogger(__name__)

CLIPS_TIMEOUT = aiohttp.ClientTimeout(total=20, sock_connect=10, sock_read=15)
FILE_TIMEOUT = aiohttp.ClientTimeout(total=None, sock_connect=10, sock_read=60)

_PASS_HEADERS = (
    "Content-Type",
    "Content-Length",
    "Content-Range",
    "Accept-Ranges",
    "Last-Modified",
    "ETag",
)


class _BlinkView(HomeAssistantView):
    requires_auth = False

    def __init__(self, hass: HomeAssistant, base: str, token: str, name: str) -> None:
        self.hass = hass
        self.base = base.rstrip("/")
        self.session = async_get_clientsession(hass)
        self.name = name


class BlinkClipsView(_BlinkView):
    def __init__(self, hass: HomeAssistant, base: str, token: str) -> None:
        super().__init__(hass, base, token, f"api:blinkpi:{token[:8]}:clips")
        self.url = f"/api/blinkpi/{token}/api/clips"

    async def get(self, request: web.Request) -> web.Response:
        try:
            async with self.session.get(f"{self.base}/api/clips", timeout=CLIPS_TIMEOUT) as resp:
                body = await resp.read()
                return web.Response(
                    body=body,
                    status=resp.status,
                    content_type=resp.headers.get("Content-Type", "application/json"),
                )
        except (aiohttp.ClientError, TimeoutError) as err:
            _LOGGER.debug("blinkpi clips proxy failed: %s", err)
            return web.json_response({"error": f"blinkpi unreachable: {err}"}, status=502)


class BlinkFileView(_BlinkView):
    """Proxy thumbnail or clip bytes, preserving Range so video seeking works."""

    def __init__(self, hass: HomeAssistant, base: str, token: str, kind: str) -> None:
        super().__init__(hass, base, token, f"api:blinkpi:{token[:8]}:{kind}")
        self.kind = kind
        self.url = f"/api/blinkpi/{token}/{kind}/{{rel_path:.+}}"

    async def get(self, request: web.Request, rel_path: str) -> web.StreamResponse:
        upstream = f"{self.base}/{self.kind}/{quote(rel_path)}"
        headers: dict[str, str] = {}
        rng = request.headers.get("Range")
        if rng:
            headers["Range"] = rng
        try:
            async with self.session.get(upstream, headers=headers, timeout=FILE_TIMEOUT) as resp:
                if resp.status not in (200, 206):
                    return web.Response(status=resp.status, text="blinkpi returned an error")
                response = web.StreamResponse(status=resp.status)
                for h in _PASS_HEADERS:
                    v = resp.headers.get(h)
                    if v:
                        response.headers[h] = v
                await response.prepare(request)
                async for chunk in resp.content.iter_chunked(64 * 1024):
                    await response.write(chunk)
                await response.write_eof()
                return response
        except (aiohttp.ClientError, TimeoutError) as err:
            _LOGGER.debug("blinkpi %s proxy failed: %s", self.kind, err)
            return web.Response(status=502, text=f"blinkpi unreachable: {err}")


class FrigateClipView(_BlinkView):
    """Proxy a Frigate time-range recording clip, preserving Range so seeking works."""

    def __init__(self, hass: HomeAssistant, frigate_base: str, token: str) -> None:
        super().__init__(hass, frigate_base, token, f"api:blinkpi:{token[:8]}:frigate-clip")
        self.url = f"/api/blinkpi/{token}/frigate-clip"

    async def get(self, request: web.Request) -> web.StreamResponse:
        camera = request.query.get("camera", "")
        try:
            start = int(float(request.query.get("start", "")))
            end = int(float(request.query.get("end", "")))
        except (TypeError, ValueError):
            return web.Response(status=400, text="start/end must be unix seconds")
        if not camera or end <= start:
            return web.Response(status=400, text="camera and end>start required")
        upstream = frigate_range_url(self.base, camera, start, end)
        headers: dict[str, str] = {}
        rng = request.headers.get("Range")
        if rng:
            headers["Range"] = rng
        try:
            async with self.session.get(upstream, headers=headers, timeout=FILE_TIMEOUT) as resp:
                if resp.status not in (200, 206):
                    return web.Response(status=resp.status, text="frigate returned an error")
                response = web.StreamResponse(status=resp.status)
                for h in _PASS_HEADERS:
                    v = resp.headers.get(h)
                    if v:
                        response.headers[h] = v
                await response.prepare(request)
                async for chunk in resp.content.iter_chunked(64 * 1024):
                    await response.write(chunk)
                await response.write_eof()
                return response
        except (aiohttp.ClientError, TimeoutError) as err:
            _LOGGER.debug("frigate clip proxy failed: %s", err)
            return web.Response(status=502, text=f"frigate unreachable: {err}")


class BlinkCardView(_BlinkView):
    """Serve the matching blink-alerts-card.js (bundled with this integration) at a same-origin path.

    The Lovelace resource points here, so the card loads from the HA host itself (HTTPS + remote
    included) and needs no marketplace plugin of its own.
    """

    def __init__(self, hass: HomeAssistant, base: str, token: str) -> None:
        super().__init__(hass, base, token, f"api:blinkpi:{token[:8]}:card")
        self.url = f"/api/blinkpi/{token}/card.js"

    async def get(self, request: web.Request) -> web.Response:
        path = Path(__file__).parent / "blink-alerts-card.js"
        body = await self.hass.async_add_executor_job(path.read_bytes)
        return web.Response(
            body=body,
            content_type="text/javascript",
            headers={"Cache-Control": "no-store", "Access-Control-Allow-Origin": "*"},
        )


class BlinkPiViews:
    """The views for one config entry."""

    def __init__(
        self,
        hass: HomeAssistant,
        base: str,
        token: str,
        frigate_base: str = "http://192.168.1.99:5001",
    ) -> None:
        self._views = [
            BlinkClipsView(hass, base, token),
            BlinkFileView(hass, base, token, "thumbnail"),
            BlinkFileView(hass, base, token, "clip"),
            BlinkCardView(hass, base, token),
            FrigateClipView(hass, frigate_base, token),
        ]

    def register(self) -> None:
        for view in self._views:
            try:
                view.hass.http.register_view(view)
            except Exception as err:  # noqa: BLE001 - a reload can hit an already-registered name
                _LOGGER.warning("blinkpi: could not register %s (%s)", view.url, err)
