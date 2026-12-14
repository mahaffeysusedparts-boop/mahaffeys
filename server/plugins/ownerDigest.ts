import { definePlugin } from "nitro";
import { isDatabaseConfigured } from "../utils/backups";
import { query } from "../utils/db";
import { isLocalPreview } from "../utils/databaseMode";
import { buildOwnerDigest, msUntilOwnerDigest } from "../utils/ownerDigest";
import { sendPhonePush } from "../utils/phoneNotifications";

const MARKER = "mahaffeys_owner_digest";

/**
 * One evening text to the owner at 7:00pm America/New_York.
 * Recipients come from the Daily owner digest rule, or approved administrators
 * when that rule has not been saved yet.
 */
export default definePlugin(() => {
  if (!isDatabaseConfigured() || isLocalPreview()) return;

  const run = async () => {
    try {
      const tickets = (await query<{ value: unknown }>("SELECT value FROM app_state WHERE key='mahaffeys_tickets'")).rows[0]?.value;
      const events = (await query<{ value: unknown }>("SELECT value FROM app_state WHERE key='mahaffeys_scale_events'")).rows[0]?.value;
      const digest = buildOwnerDigest(Array.isArray(tickets) ? tickets : [], Array.isArray(events) ? events : []);
      const marker = (await query<{ value: { date?: string } }>("SELECT value FROM app_state WHERE key=$1", [MARKER])).rows[0]?.value;
      if (marker?.date === digest.date) return;
      const rule = (await query<{ recipient_ids: string[] }>("SELECT recipient_ids FROM phone_notification_rules WHERE action='owner.daily_digest'")).rows[0];
      const recipients = rule?.recipient_ids?.length
        ? rule.recipient_ids
        : (await query<{ id: string }>("SELECT id FROM users WHERE status='approved' AND role='admin'")).rows.map((row) => row.id);
      if (recipients.length) await sendPhonePush(recipients, digest.title, digest.body);
      await query(
        `INSERT INTO app_state(key,value,updated_at) VALUES($1,$2::jsonb,NOW())
         ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value, updated_at=EXCLUDED.updated_at`,
        [MARKER, JSON.stringify({ date: digest.date })],
      );
    } catch (error) {
      console.warn("[owner-digest] not sent", error instanceof Error ? error.message : error);
    }
  };

  const timer = setTimeout(function tick() {
    void run();
    setTimeout(tick, msUntilOwnerDigest());
  }, msUntilOwnerDigest());
  if (typeof timer.unref === "function") timer.unref();
});
