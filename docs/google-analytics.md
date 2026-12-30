# Google Analytics 4

The yard app can send business activity to the same GA4 property as the Wix marketing site (`https://www.mahaffeysusedparts.com`). Property `572038991`, web stream Measurement ID `G-DY53WLZDPS`.

Sending stays off until both env vars are set. Missing config does not change scale, intake, receipts, or the people counter.

## Server env vars

On the office rack, Compose reads `/var/www/mahaffeys/.env`. An untracked `compose.override.yaml` in that directory can also pass env into the `mahaffeys` service. After changing env, recreate the app container. Do not commit the API secret.

```ini
GA_MEASUREMENT_ID=G-DY53WLZDPS
GA_API_SECRET=replace-with-the-measurement-protocol-secret
# Optional stable client id. Defaults to mahaffeys-yard.
# GA_CLIENT_ID=mahaffeys-yard
```

Create the Measurement Protocol secret in GA4: **Admin → Data streams → the web stream → Measurement Protocol API secrets**.

`NITRO_GA_MEASUREMENT_ID`, `NITRO_GA_API_SECRET`, and `NITRO_GA_CLIENT_ID` are accepted as aliases.

## What is sent

Server events go to `https://www.google-analytics.com/mp/collect` with a stable `client_id` and `timestamp_micros` for when the yard event happened. Events older than 72 hours are skipped. Re-saves, payment retries, and webhook retries reuse the same event key and are not counted twice.

| Event | When | Main parameters |
| --- | --- | --- |
| `scale_ticket_paid` | Scrap ticket payment recorded | `material`, `material_category`, `weight_lb`, `weight_tons`, `value`, `currency`, `payment_method`, `ticket_type`, `line_count` |
| `scale_ticket_material` | Each paid scrap line | `material`, `material_category`, `weight_lb`, `weight_tons`, `line_value`, `currency`, `payment_method` |
| `car_bought` | New car salvage ticket saved | `value`, `currency`, `weight_lb`, `weight_tons`, `car_category=complete_car`, `payment_method`, `ticket_type` |
| `ticket_voided` | Ticket voided | same totals as the original ticket, plus `voided_paid` |
| `car_lead_received` | New Sell Your Junk Car Wix webhook lead | `lead_runs`, `lead_has_title` |
| `people_counter_day` | Once per counter after close, or on day rollover | `counter_id`, `count_forward`, `count_reverse`, `business_date`, `incomplete` |
| `people_counter_adjust` | Later correction of a day already sent | signed `delta_forward` / `delta_reverse` plus the new counts |
| `ga_debug_test` | Admin **Send test event** | debug flag and sample non-PII params |

Use `scale_ticket_paid` for payout totals. Use `scale_ticket_material` for material mix. Do not add `value` and `line_value` together.

Void events keep the original amounts so reports can subtract them. A void does not rewrite the earlier paid or bought event.

Public inventory pages (`/inventory` and `/inventory/vehicle/...`) load gtag `G-DY53WLZDPS` for page views. Reported paths are `/inventory` and `/inventory/vehicle`. Vehicle titles use year, make, and model. Staff pages do not load the tag.

## Privacy

Google never receives seller or customer names, addresses, phone numbers, license or ID numbers or photos, VINs, plate numbers, check numbers, or employee names or usernames. Payloads are limited to amounts, weights, materials or categories, counts, payment method, and similar non-personal fields.

## Custom dimensions and metrics to register

In GA4 **Admin → Custom definitions**, register:

**Event-scoped dimensions**

- `ticket_type`
- `payment_method`
- `material`
- `material_category`
- `car_category`
- `counter_id`
- `business_date`
- `lead_runs`
- `lead_has_title`

**Event-scoped metrics**

- `weight_lb`
- `weight_tons`
- `line_value`
- `line_count`
- `count_forward`
- `count_reverse`
- `delta_forward`
- `delta_reverse`
- `voided_paid`
- `incomplete`

`value` and `currency` are standard GA4 purchase parameters.

## How to verify

1. Confirm **Settings → Yard settings → Google Analytics** shows Sending enabled. The API secret is never displayed.
2. Click **Send test event**. The server validates against `/debug/mp/collect`, then sends `ga_debug_test`.
3. In GA4, open **Admin → DebugView** or **Reports → Realtime** and look for `ga_debug_test` and later yard events.
4. Pay a scrap ticket, save a car, void a ticket, or submit a website car lead, then confirm the matching event name.
5. People-counter days appear after close (plus a short sync delay) or after the yard date rolls over.

Administrators can read status from `GET /api/admin/ga/status` and send a test with `POST /api/admin/ga/test`.
