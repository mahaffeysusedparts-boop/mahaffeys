import { mergeInventory } from "../../server/utils/inventory";
import { storageService } from "@/services/storageService";
import type { PullYardVehicle } from "@/types/scrap";

export interface VehicleSummary {
  records: number;
  onLot: number;
  available: number;
  pending: number;
  crushed: number;
}

export function summarizeVehicles(vehicles: Array<Pick<PullYardVehicle, "status">>): VehicleSummary {
  const available = vehicles.filter((vehicle) => vehicle.status === "AVAILABLE").length;
  const pending = vehicles.filter((vehicle) => vehicle.status === "PENDING").length;
  const crushed = vehicles.filter((vehicle) => vehicle.status === "CRUSHED").length;
  return { records: vehicles.length, available, pending, crushed, onLot: vehicles.length - crushed };
}

/** Saved yard rows plus salvage tickets that were never copied onto the yard list. */
export function currentYardInventory(): PullYardVehicle[] {
  return mergeInventory(
    storageService.getPullYardVehicles(),
    storageService.getTickets(),
    storageService.getRemovedInventoryVehicles(),
  );
}

export function currentVehicleSummary(): VehicleSummary {
  return summarizeVehicles(currentYardInventory());
}
