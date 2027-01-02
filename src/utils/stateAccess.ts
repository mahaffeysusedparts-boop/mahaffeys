import { METAL_PRICE_LAYOUT_KEY } from "@/utils/metalPriceLayout";

/**
 * Who may write a shared yard record.
 *
 * Administrators can write any allowed key. Yard managers can write any allowed
 * key except price catalogs. Scale operators stay on the scale desk. Yard
 * employees stay on the yard, the fleet, and the team board. Every other role
 * is refused.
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
  "mahaffeys_tools",
  "mahaffeys_tool_checkouts",
  "mahaffeys_timeclock",
  "mahaffeys_checklists",
  "mahaffeys_tasks",
]);

/** Machine records, schedules, and maintenance history are written only by an administrator or a dedicated fleet endpoint. */
export const FLEET_STATE_KEYS = new Set([
  "mahaffeys_equipment",
  "mahaffeys_maintenance_logs",
]);

/** Scrap, parts-adjacent buy rates, converter codes, and their arrangement. Administrators only. */
export const PRICE_STATE_KEYS = new Set([
  "mahaffeys_metals",
  METAL_PRICE_LAYOUT_KEY,
  "mahaffeys_car_rates",
  "mahaffeys_cat_codes",
  "mahaffeys_rate_history",
]);

export function canEditPrices(role: string | undefined | null): boolean {
  return role === "admin";
}

/** Cash, settings, and shipments stay with managers. Price catalogs do not. */
export const MANAGER_STATE_KEYS = new Set([
  "mahaffeys_settings",
  "mahaffeys_nmvtis_logs",
  "mahaffeys_cash_drawer",
  "mahaffeys_shipments",
  "mahaffeys_mills",
  "mahaffeys_operations_goals",
  "mahaffeys_operations_alert_rules",
  "mahaffeys_operations_alerts",
  "mahaffeys_operations_summaries",
]);

export function stateWriteDenial(role: string, key: string): string | null {
  if (PRICE_STATE_KEYS.has(key)) {
    return canEditPrices(role) ? null : "Only an administrator can change prices.";
  }
  if (FLEET_STATE_KEYS.has(key)) {
    return role === "admin" ? null : "Only an administrator can change machine records and service schedules.";
  }
  if (MANAGER_ROLES.has(role)) return null;
  if (role === "scale_operator" && SCALE_KEYS.has(key)) return null;
  if (role === "yard_employee" && YARD_KEYS.has(key)) return null;
  return "Your role cannot change this shared yard record.";
}
