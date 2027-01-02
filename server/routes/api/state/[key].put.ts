import { defineHandler } from "nitro";
import { createError, getRouterParam, readBody } from "nitro/h3";
import { requireUser } from "../../../utils/auth";
import { auditFor, recordAudit } from "../../../utils/audit";
import { withTransaction } from "../../../utils/db";
import { protectFinancialState } from '../../../utils/financialState';
import { METAL_PRICE_LAYOUT_KEY } from '../../../../src/utils/metalPriceLayout';
import { stateWriteDenial } from '../../../../src/utils/stateAccess';
import { applyStarterSchedules } from '../../../../src/utils/starterSchedules';
import type { EquipmentItem } from '../../../../src/types/scrap';
import { queueTicketListDiff } from '../../../utils/gaAnalytics';

const ALLOWED_KEYS = new Set([
  "mahaffeys_metals", METAL_PRICE_LAYOUT_KEY, "mahaffeys_car_rates", "mahaffeys_customers", "mahaffeys_tickets",
  "mahaffeys_settings", "mahaffeys_nmvtis_logs", "mahaffeys_cat_codes", "mahaffeys_container_drops",
  "mahaffeys_cash_drawer", "mahaffeys_yard_bays", "mahaffeys_yard_layout", "mahaffeys_pull_parts", "mahaffeys_pull_yard_vehicles",
  "mahaffeys_removed_inventory_vehicles", "mahaffeys_core_returns", "mahaffeys_admission_passes", "mahaffeys_ip_cameras",
  "mahaffeys_shipments", "mahaffeys_mills", "mahaffeys_timeclock", "mahaffeys_checklists", "mahaffeys_tasks", "mahaffeys_equipment", "mahaffeys_maintenance_logs", "mahaffeys_rate_history",
  "mahaffeys_tools", "mahaffeys_tool_checkouts",
  "mahaffeys_operations_goals", "mahaffeys_operations_alert_rules", "mahaffeys_operations_alerts", "mahaffeys_operations_summaries",
  "mahaffeys_scale_events", "mahaffeys_scale_journal_epoch",
]);

export default defineHandler(async (event) => {
  const user = await requireUser(event);
  const key = getRouterParam(event, "key");
  if (!key || !ALLOWED_KEYS.has(key)) throw createError({ statusCode: 400, statusMessage: "Invalid shared data key" });
  const denial = stateWriteDenial(user.role, key);
  if (denial) throw createError({ statusCode: 403, statusMessage: denial });
  const body = await readBody<{ value?: unknown }>(event, { limit: 500 * 1024 * 1024 });
  if (!("value" in body)) throw createError({ statusCode: 400, statusMessage: "A value is required" });
  const now = new Date();
  const serialized = JSON.stringify(body.value);
  let previousTickets: unknown = [];
  const committed = await withTransaction(async (client) => {
    if (key === "mahaffeys_tickets") {
      previousTickets = (await client.query("SELECT value FROM app_state WHERE key=$1", [key])).rows[0]?.value ?? [];
    }
    let value = await protectFinancialState(client,key,body.value,user.role,user.fullName,user.id);
    if (key === "mahaffeys_equipment" && Array.isArray(value)) value = applyStarterSchedules(value as EquipmentItem[]).equipment;
    await client.query(`
      INSERT INTO app_state (key, value, updated_at, updated_by) VALUES ($1, $2::jsonb, $3, $4)
      ON CONFLICT(key) DO UPDATE SET value = EXCLUDED.value, updated_at = EXCLUDED.updated_at, updated_by = EXCLUDED.updated_by
    `, [key, JSON.stringify(value), now, user.id]);
    return value;
  });
  if (key === "mahaffeys_tickets") queueTicketListDiff(previousTickets, committed);
  await recordAudit(auditFor(user, {
    action: "state.write",
    entity: "app_state",
    entityId: key,
    detail: { sizeBytes: serialized.length, workstation: user.username },
  }));
  return { ok: true, updatedAt: now.toISOString(), value: committed };
});
