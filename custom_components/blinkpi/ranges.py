"""Pure URL helpers for the BlinkPi proxy (no Home Assistant imports, easy to unit test)."""
from __future__ import annotations

from urllib.parse import quote


def frigate_range_url(frigate_base: str, camera: str, start, end) -> str:
    """Frigate time-range export URL. Unix seconds only (ISO strings return 422)."""
    return (
        f"{frigate_base.rstrip('/')}/api/{quote(camera, safe='')}"
        f"/start/{int(float(start))}/end/{int(float(end))}/clip.mp4"
    )
