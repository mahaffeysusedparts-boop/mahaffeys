# Office TV dashboard

The office TV board is a signed-in, read-only page at `/tv`. It is meant to stay open all day on a television or iPad in the office.

## Open it

1. Sign in with a staff or admin account.
2. Open **More → Office → Office TV**, or go to `/tv`.
3. On a TV, use the browser full-screen or kiosk mode and leave the tab open.

The page refreshes about every 45 seconds. If the server drops during a deploy, the last good numbers stay on screen and the board retries on its own.

Sessions last 14 days. While the TV is polling, the session is extended at most twice a day so a kiosk can stay signed in without writing the disk on every refresh.

## What it shows

Today uses the America/New_York business day:

- Ticket count, pounds and tons bought, and total paid out, split into cash and check
- Top material pounds
- Comparison with the same weekday last week, plus the previous open day
- People-counter totals when that data is stored
- Fullest material bins
- Recent finalized tickets with time, material, and weight

Seller names, ID numbers, phone numbers, plates, and per-ticket dollar amounts are not shown. The public inventory pages are unchanged.

## Privacy on the TV

The TV page does not download the full ticket list. After sign-in it only polls `GET /api/office-tv/summary`, which requires a yard login.
