import { describe, expect, it } from "vitest";
import type { EquipmentItem } from "@/types/scrap";
import { summarizeYardAlerts, yardAlertCopy } from "./yardAlerts";

const machine = (overrides: Partial<EquipmentItem>): EquipmentItem => ({
  id: "eq",
  name: "Track hoe",
  assetType: "Hoe",
  meterLabel: "Hours",
  meterReading: 200,
  ...overrides,
});

describe("daily yard alerts", () => {
  it("describes expiring cards and overdue machine service for managers", () => {
    const summary = summarizeYardAlerts(
      [{ employeeName: "Dale", typeName: "Forklift", expiresOn: "2026-05-01", window: "overdue" }],
      [machine({
        serviceItems: [{ id: "oil", name: "Oil & filter", intervalHours: 100, lastServiceHours: 50 }],
      })],
      "2026-06-01",
    );
    const copy = yardAlertCopy(summary);
    expect(summary.overdueMachines).toEqual(["Track hoe"]);
    expect(copy?.title).toBe("Yard items overdue");
    expect(copy?.body).toContain("Dale Forklift");
    expect(copy?.body).toContain("Track hoe");
    expect(copy?.url).toBe("/team");
  });

  it("stays quiet when nothing is due", () => {
    expect(yardAlertCopy(summarizeYardAlerts([], [machine({ nextServiceDue: "" })], "2026-06-01"))).toBeNull();
  });
});
