import { describe, expect, it } from "vitest";
import type { EquipmentItem } from "@/types/scrap";
import { listDueServices } from "./fleetDue";

const machine = (overrides: Partial<EquipmentItem>): EquipmentItem => ({
  id: "eq",
  name: "Cat loader",
  assetType: "Loader",
  meterLabel: "Hours",
  meterReading: 250,
  ...overrides,
});

describe("due services", () => {
  it("lists overdue items first with hours left", () => {
    const rows = listDueServices([
      machine({
        serviceItems: [
          { id: "oil", name: "oil change", intervalHours: 200, lastServiceHours: 0 },
          { id: "filters", name: "hydraulic filters", intervalHours: 250, lastServiceHours: 20 },
        ],
      }),
    ], "2026-06-01");
    expect(rows[0].status).toBe("overdue");
    expect(rows[0].label).toContain("Cat loader");
    expect(rows.some((row) => row.service === "hydraulic filters" && row.status === "due_soon")).toBe(true);
  });

  it("returns nothing when every enabled service is ok", () => {
    expect(listDueServices([machine({ serviceItems: [{ id: "oil", name: "oil", intervalHours: 250, lastServiceHours: 200 }] })], "2026-06-01")).toEqual([]);
  });
});
