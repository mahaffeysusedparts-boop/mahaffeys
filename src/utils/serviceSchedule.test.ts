import { describe, expect, it } from "vitest";
import type { EquipmentItem, ServiceItem } from "@/types/scrap";
import { applyMachineCheck, gradePreUseCheck, machineAttention, machineChecklist, serviceItemWindow, starterServiceItems } from "./serviceSchedule";

const service = (overrides: Partial<ServiceItem>): ServiceItem => ({ id: "oil", name: "Oil & filter", ...overrides });
const machine = (overrides: Partial<EquipmentItem> = {}): EquipmentItem => ({
  id: "eq-1",
  name: "Bobcat",
  assetType: "Loader",
  meterLabel: "Hours",
  meterReading: 500,
  ...overrides,
});

describe("service intervals", () => {
  it("moves hour due status from the meter without calling a fresh item overdue", () => {
    const item = service({ intervalHours: 100, lastServiceHours: 500 });
    expect(serviceItemWindow(item, 550, "2026-06-01")).toBe("ok");
    expect(serviceItemWindow(item, 590, "2026-06-01")).toBe("due_soon");
    expect(serviceItemWindow(item, 600, "2026-06-01")).toBe("overdue");
    expect(serviceItemWindow(service({ intervalHours: 100 }), 500, "2026-06-01")).toBe("ok");
  });

  it("treats a date due today as due soon and a past date as overdue", () => {
    const item = service({ intervalDays: 30, lastServiceDate: "2026-01-01" });
    expect(serviceItemWindow(item, 0, "2026-01-20")).toBe("ok");
    expect(serviceItemWindow(item, 0, "2026-01-31")).toBe("due_soon");
    expect(serviceItemWindow(item, 0, "2026-02-01")).toBe("overdue");
  });

  it("flags the machine when any service item is due and ignores a blank legacy date", () => {
    const attention = machineAttention(machine({
      nextServiceDue: "",
      serviceItems: [service({ intervalHours: 50, lastServiceHours: 400 })],
    }), "2026-06-01");
    expect(attention.window).toBe("overdue");
    expect(attention.overdueNames).toContain("Oil & filter");
    expect(machineAttention(machine({ nextServiceDue: "" }), "2026-06-01").window).toBe("ok");
  });

  it("flags a failed pre-use item and clears it on the next passing check", () => {
    const labels = machineChecklist({});
    const graded = gradePreUseCheck(labels, labels.map((label) => ({ label, passed: label !== "Lights and horn" })));
    expect(graded.error).toBeNull();
    expect(graded.failed).toBe(true);
    const flagged = applyMachineCheck([machine({ status: "Active" })], "eq-1", { hourReading: 510, failed: true, summary: graded.summary });
    expect(flagged[0].status).toBe("Down for service");
    expect(flagged[0].failedPreUseCheck).toBe(true);
    expect(flagged[0].meterReading).toBe(510);
    const cleared = applyMachineCheck(flagged, "eq-1", { hourReading: 511, failed: false, summary: "" });
    expect(cleared[0].status).toBe("Active");
    expect(cleared[0].failedPreUseCheck).toBe(false);
    expect(gradePreUseCheck(labels, [{ label: labels[0], passed: true }]).error).toBe("Answer every item on the checklist.");
  });

  it("starts standard items from the current hour meter", () => {
    const items = starterServiceItems(1200, "2026-06-01");
    expect(items.map((item) => item.name)).toEqual(["Oil & filter", "Grease", "Air filter", "Hydraulic", "Fuel filter", "Tracks / tires"]);
    expect(items.every((item) => item.lastServiceHours === 1200 && !item.intervalHours)).toBe(true);
  });
});
