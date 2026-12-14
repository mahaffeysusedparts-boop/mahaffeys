import { METAL_PRICE_LAYOUT_KEY } from "@/utils/metalPriceLayout";

/**
 * Who may write a shared yard record.
 *
 * Administrators and yard managers can write any allowed key. Scale operators
 * stay on the scale desk. Yard employees stay on the yard, the fleet, and the
 * team board. Every other role is refused.
 */
const MANAGER_ROLES = new Set(["admin", "yard_manager"]);

const SCALE_KEYS = new Set([
  "mahaffeys_customers",
  "mahaffeys_tickets",
  "mahaffeys_admission_passes",
  "mahaffeys_ip_cameras",
  "mahaffeys_scale_events",
  "mahaffeys_scale_journal_epoch",
]);

const YARD_KEYS = new Set([
  "mahaffeys_yard_bays",
  "mahaffeys_yard_layout",
  "mahaffeys_pull_parts",
  "mahaffeys_pull_yard_vehicles",
  "mahaffeys_removed_inventory_vehicles",
  "mahaffeys_core_returns",
  "mahaffeys_container_drops",
  "mahaffeys_equipment",
  "mahaffeys_maintenance_logs",
  "mahaffeys_tools",
  "mahaffeys_tool_checkouts",
  "mahaffeys_timeclock",
  "mahaffeys_checklists",
  "mahaffeys_tasks",
]);

/** Prices, cash, settings, and the metal layout stay with managers even though they are shared keys. */
export const MANAGER_STATE_KEYS = new Set([
  "mahaffeys_metals",
  METAL_PRICE_LAYOUT_KEY,
  "mahaffeys_car_rates",
  "mahaffeys_cat_codes",
  "mahaffeys_settings",
  "mahaffeys_nmvtis_logs",
  "mahaffeys_cash_drawer",
  "mahaffeys_shipments",
  "mahaffeys_mills",
  "mahaffeys_rate_history",
  "mahaffeys_operations_goals",
  "mahaffeys_operations_alert_rules",
  "mahaffeys_operations_alerts",
  "mahaffeys_operations_summaries",
]);

export function stateWriteDenial(role: string, key: string): string | null {
  if (MANAGER_ROLES.has(role)) return null;
  if (role === "scale_operator" && SCALE_KEYS.has(key)) return null;
  if (role === "yard_employee" && YARD_KEYS.has(key)) return null;
  return "Your role cannot change this shared yard record.";
}
