import type { PullYardVehicle, Ticket } from "../../src/types/scrap";
import { query } from "./db";
import { mergeInventory } from "./inventory";

interface StateRow {
  key: string;
  value: unknown;
  updated_at: Date | string;
}

export interface MergedInventoryState {
  vehicles: PullYardVehicle[];
  updatedAt: string | null;
}

export async function loadMergedInventory(): Promise<MergedInventoryState> {
  const result = await query<StateRow>(`
    SELECT key, value, updated_at
    FROM app_state
    WHERE key = ANY($1::text[])
  `, [["mahaffeys_pull_yard_vehicles", "mahaffeys_tickets", "mahaffeys_removed_inventory_vehicles"]]);
  const state = new Map(result.rows.map((row) => [row.key, row.value]));
  const vehicles = Array.isArray(state.get("mahaffeys_pull_yard_vehicles"))
    ? state.get("mahaffeys_pull_yard_vehicles") as PullYardVehicle[]
    : [];
  const tickets = Array.isArray(state.get("mahaffeys_tickets"))
    ? state.get("mahaffeys_tickets") as Ticket[]
    : [];
  const removedIds = Array.isArray(state.get("mahaffeys_removed_inventory_vehicles"))
    ? state.get("mahaffeys_removed_inventory_vehicles") as string[]
    : [];
  const updatedAt = result.rows
    .map((row) => row.updated_at instanceof Date ? row.updated_at.toISOString() : String(row.updated_at))
    .sort()
    .at(-1) || null;
  return { vehicles: mergeInventory(vehicles, tickets, removedIds), updatedAt };
}
