import { defineHandler } from "nitro";
import { createError, readBody } from "nitro/h3";
import { requireAdmin } from "../../../utils/auth";
import { withTransaction } from "../../../utils/db";
import { protectFinancialState } from '../../../utils/financialState';
import { METAL_PRICE_LAYOUT_KEY } from '../../../../src/utils/metalPriceLayout';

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
  const admin = await requireAdmin(event);
  const body = await readBody<{ state?: Record<string, unknown> }>(event, { limit: 500 * 1024 * 1024 });
  if (!body.state || typeof body.state !== "object") throw createError({ statusCode: 400, statusMessage: "Shared state is required" });
  const now = new Date();
  await withTransaction(async (client) => {
    for (const [key, value] of Object.entries(body.state!)) {
      if (!ALLOWED_KEYS.has(key)) continue;
      const protectedValue = await protectFinancialState(client,key,value,admin.role,admin.fullName,admin.id);
      await client.query(`
        INSERT INTO app_state (key, value, updated_at, updated_by) VALUES ($1, $2::jsonb, $3, $4)
        ON CONFLICT(key) DO UPDATE SET value = EXCLUDED.value, updated_at = EXCLUDED.updated_at, updated_by = EXCLUDED.updated_by
      `, [key, JSON.stringify(protectedValue), now, admin.id]);
    }
  });
  return { ok: true, updatedAt: now.toISOString() };
});
