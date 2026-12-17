# BlinkPi proxy

Home Assistant custom integration that makes the **BlinkPi** camera clips and the
`blink-alerts-card` Lovelace card reachable through Home Assistant itself — same-origin, so they
work over HTTPS (e.g. `https://hass.example.com`) and away from the LAN.

## What it serves

With a random `<token>` chosen when the integration is added:

| Path | Upstream |
| --- | --- |
| `GET /api/blinkpi/<token>/api/clips` | `<url>/api/clips` |
| `GET /api/blinkpi/<token>/thumbnail/<path>` | `<url>/thumbnail/<path>` |
| `GET /api/blinkpi/<token>/clip/<path>` | `<url>/clip/<path>` (Range-aware) |
| `GET /api/blinkpi/<token>/card.js` | the bundled `blink-alerts-card.js` |

The views need no HA auth (the same pattern as the Frigate integration's notification proxy);
the random token is the secret path segment.

## Install

1. Home Assistant → **Settings → Devices & services → Add integration → Marketplace** →
   add custom repository `feletoch/ha-blinkpi-proxy` (category *integration*) → install → restart HA.
2. **Settings → Devices & services → Add integration → BlinkPi proxy**: base URL
   `http://192.168.1.166:8080` and a path token (any random string, e.g. 24+ URL-safe chars).
3. Lovelace resource: `/api/blinkpi/<token>/card.js` (module).
4. Alerts view card:

```yaml
type: custom:blink-alerts-card
frigate_client_id: frigate
cameras: [front_door]
labels: [person, car]
event_count: 12
blink_url: /api/blinkpi/<token>
pair_window: 30
max_height: calc(100vh - 70px)
```
