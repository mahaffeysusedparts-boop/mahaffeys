# Car Leads

Office staff open **Car Leads** from the Dashboard. Website submissions from the Wix form **Sell Your Junk Car** land on that page, newest first. Each lead keeps:

1. Name
2. Location
3. Year, Make & Model
4. Does it run?
5. Do you have the title?
6. Phone Number
7. Other Info on the Car

Staff can add a phone-in lead, change status, keep notes, and use **Forward to Phone** to send a clean summary to any number. Recently used buyer or tow-driver numbers stay on the forward screen. The lead records every forwarded number and time.

## Connect Wix Automations

1. Set a long random secret in the server environment:
   - `CAR_LEADS_WEBHOOK_SECRET` (preferred)
   - `WIX_LEADS_WEBHOOK_SECRET` still works if that is already deployed
2. Restart the app so the webhook is open.
3. In Wix, create an Automation: **Form submitted** → **Sell Your Junk Car** → **Send HTTP request**.
4. POST to `https://YOUR-YARD-APP-HOST/api/car-leads/webhook`.
5. Send the secret as `x-webhook-secret`, `Authorization: Bearer SECRET`, or `?secret=SECRET`.
6. Include the form fields in the JSON body. Nested Automations payloads under `data` are accepted.

The older path `/api/leads/wix-webhook` accepts the same secret and payload.

## Forwarding without a paid SMS account

**Open in Messages** uses an iPad/iPhone `sms:` link with the lead text already filled in. **Copy Lead Text** copies the same summary for any other messaging app. Both actions still save the forwarded number and time.

Optional Twilio keys (`TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER`) add a **Send Text** button that sends from the office server.
