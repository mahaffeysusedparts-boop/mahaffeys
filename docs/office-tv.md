# Office TV dashboard

The office TV board is a signed-in page at `/tv`. It is meant to stay open all day on a television or iPad in the office.

## Open it

1. Sign in with a staff or admin account.
2. Open **More → Office → Office TV**, or go to `/tv`.
3. On a TV, use the browser full-screen or kiosk mode and leave the tab open.

Yard totals refresh about every 45 seconds. The live scale reading refreshes about every 1.5 seconds. Camera pictures refresh about every 4 seconds. If the server drops during a deploy, the last good numbers stay on screen and the board retries on its own.

Sessions last 14 days. While the TV is polling the summary, the session is extended at most twice a day so a kiosk can stay signed in without writing the disk on every refresh.

## What it shows

Today uses the America/New_York business day:

- Ticket count, pounds and tons bought, and total paid out, split into cash and check
- Top material pounds
- Comparison with the same weekday last week
- Yard weather for 1475 N Rocky River Rd, Lancaster, SC 29720
- Live truck-scale weight, with stable or in-motion status
- Front, scale, and back camera pictures
- People-counter totals when that data is stored
- Fullest material bins
- Recent finalized tickets with time, material, and weight
- Shelly switch state, with a tap-to-confirm on/off control

Seller names, ID numbers, phone numbers, plates, and per-ticket dollar amounts are not shown. The public inventory pages are unchanged.

The TV can read the scale and cameras. It cannot zero the scale or capture a ticket weight. Scale and camera views are read-only.

## Weather

The server fetches weather and caches it for about 12 minutes. The TV never calls a weather provider. Open-Meteo is tried first. If that request fails, the server uses the National Weather Service. If both fail, the last cached reading stays on screen with its time.

## Cameras

The TV uses the same authenticated go2rtc bridge as the Cameras page:

- `a-front`, `b-front-left`, `c-front-right` for the front of the building
- `h-shed` for the scale
- `f-back` for the back

Pictures are snapshots, which is lighter on the server than five live video players. An offline camera shows a placeholder and does not break the page.

`NITRO_GO2RTC_URL` and `NITRO_GO2RTC_STREAMS` must already be set for live pictures. See the camera notes in `.env.example`.

## Shelly switches

The browser never talks to a Shelly. The app server calls the device on the yard LAN.

Set `SHELLY_DEVICES` to a JSON list. There is no default IP.

```ini
SHELLY_DEVICES=[{"id":"scale-light","name":"Scale light","host":"192.168.1.80","channel":0}]

`port` is optional and defaults to 80.
```

Optional `username` and `password` are sent as HTTP Basic auth. `channel` is the Shelly switch id, usually `0`.

The server asks `GET /shelly` and then uses:

- Gen1: `GET /relay/0` and `GET /relay/0?turn=on|off`
- Gen2 / Plus: `GET /rpc/Switch.GetStatus?id=0` and `GET /rpc/Switch.Set?id=0&on=true|false`

Only a signed-in staff or admin session can change a switch, and the TV asks for a confirm tap first. Each change is written to the audit log with who, what, and when. An unreachable device shows Offline.

Docker Compose passes `SHELLY_DEVICES` into the app container. After editing `.env`, recreate the app container so it picks up the list.

## Privacy on the TV

The TV page does not download the full ticket list. After sign-in it polls the office TV endpoints, which require a yard login.
