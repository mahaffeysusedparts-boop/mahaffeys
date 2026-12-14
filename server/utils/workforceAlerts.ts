import type { EquipmentItem } from "../../src/types/scrap";
import { certWindow } from "../../src/utils/certStatus";
import { summarizeYardAlerts, yardAlertCopy, type AlertCert } from "../../src/utils/yardAlerts";
import { yardDate } from "../../src/utils/yardDates";
import { query } from "./db";
import { sendPhonePush } from "./phoneNotifications";

let running = false;

function easternHour(date = new Date()) {
  const hour = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "2-digit", hourCycle: "h23" }).formatToParts(date).find((part) => part.type === "hour");
  return Number(hour?.value ?? "0");
}

/** One push each Lancaster morning for admins and yard managers when cards or service are due. */
export async function maybeSendWorkforceAlerts(now = new Date()) {
  if (running || easternHour(now) < 6) return { sent: false };
  running = true;
  try {
    const day = yardDate(now);
    const marker = await query("SELECT yard_date FROM workforce_alert_markers WHERE yard_date = $1", [day]);
    if (marker.rows[0]) return { sent: false };
    const certRows = (await query<{ employee_name: string; type_name: string; expires_on: string }>(`
      SELECT e.display_name AS employee_name, t.name AS type_name, c.expires_on
      FROM employee_certifications c
      JOIN employees e ON e.id = c.employee_id
      JOIN certification_types t ON t.id = c.type_id
      WHERE c.expires_on IS NOT NULL
    `)).rows;
    const certs: AlertCert[] = [];
    for (const row of certRows) {
      const window = certWindow(row.expires_on, day);
      if (window !== "current") certs.push({ employeeName: row.employee_name, typeName: row.type_name, expiresOn: row.expires_on, window });
    }
    const stored = (await query("SELECT value FROM app_state WHERE key = 'mahaffeys_equipment'")).rows[0]?.value;
    const equipment = (Array.isArray(stored) ? stored : []) as EquipmentItem[];
    const copy = yardAlertCopy(summarizeYardAlerts(certs, equipment, day));
    if (!copy) return { sent: false };
    const recipients = (await query<{ id: string }>("SELECT id FROM users WHERE status = 'approved' AND role IN ('admin', 'yard_manager')")).rows.map((row) => row.id);
    if (!recipients.length) return { sent: false };
    await sendPhonePush(recipients, copy.title, copy.body, copy.url);
    await query(
      "INSERT INTO workforce_alert_markers (yard_date, summary) VALUES ($1, $2) ON CONFLICT (yard_date) DO NOTHING",
      [day, copy.body],
    );
    return { sent: true };
  } catch (error) {
    console.warn("[workforce-alerts] daily reminder failed:", error instanceof Error ? error.message : error);
    return { sent: false };
  } finally {
    running = false;
  }
}
