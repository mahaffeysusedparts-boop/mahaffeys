# People counter

The people counter is a test feature. It stays off after a normal deploy:

```bash
docker compose up -d --build mahaffeys
```

It counts people only. It does not identify anyone, store video, or use face recognition.

## What it counts

- **Lobby (`i-lobby`)**: people walking toward the junkyard door, plus a separate return count. The default line sits on the customer floor just in front of that doorway, from `(0.68, 0.64)` to `(0.74, 0.78)`, so feet can cross it before they disappear at the threshold.
- **Scale (`h-shed`)**: people walking along the truck-scale deck, counted separately as **Toward camera** and **Away from camera**. The default line crosses the deck from `(0.445, 0.298)` to `(0.595, 0.292)`. The zone covers the deck and a short stretch of ramp at each end. People on that deck are only about 4–5% of frame height, so the scale counter reads the full-resolution stream and detects on a crop around the deck.

Staff behind the lobby counter, loitering, and line jitter are ignored. Vehicles are ignored. People walking together or a few seconds apart are counted separately. A remembered crossing is reused only to suppress the same person being counted again right after a stream reconnect. A camera that is down does not stop the other counter. Weigh photos still grab `h-shed` through go2rtc snapshots while the counter reads the live stream.

## Turn it on

1. Confirm go2rtc is already on the same private Docker network as the app, with streams `i-lobby` and `h-shed`. `NITRO_GO2RTC_URL` is usually `http://go2rtc:1984`.
2. Add these lines to `.env`:

```ini
NITRO_PEOPLE_COUNTER_ENABLED=true
NITRO_PEOPLE_COUNTER_URL=http://people-counter:8090
```

3. Start the isolated counter and recreate the app so it picks up the new settings:

```bash
docker compose --profile people-counter up -d --build people-counter mahaffeys
```

The usual `docker compose up -d --build mahaffeys` command does not start the counter.

## Where to look

- Managers see today's counts, recent days, camera status, and downtime on **Dashboard** and **Operations**.
- Managers can correct a day's shown count. The raw camera count stays stored.
- Administrators adjust each counting line on **IP Cameras**, using the live lobby or H-Shed frame.
- Daily counts: `GET /api/people-counter/days?from=YYYY-MM-DD&to=YYYY-MM-DD` and `GET /api/people-counter/days/YYYY-MM-DD`. Both need a yard login.

If a camera drops, that day's row is marked incomplete and the downtime is shown. The Alarm.com bridge often reconnects after a short blip; the counter reconnects on its own and does not count the same crossing twice.

## Load

Two cameras at 6 frames per second, YOLOX-Tiny on CPU: about 1 to 1.5 CPU cores and 400 to 800 MB RAM. The H-Shed path keeps full-resolution frames and then crops the deck, so decode cost is a bit higher than the lobby path. Compose caps the counter at 2 CPUs and 1 GB so a failure cannot take the scale or intake down with it.
