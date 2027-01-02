import { describe, expect, it } from "vitest";
import type { EquipmentItem, ServiceItem } from "@/types/scrap";
import { applyMachineCheck, gradePreUseCheck, hourJumpNeedsConfirm, machineAttention, machineChecklist, parseHourReading, serviceItemStatus, serviceItemWindow, starterServiceItems } from "./serviceSchedule";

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
    expect(serviceItemStatus(item, 550, "2026-06-01")).toBe("ok");
    expect(serviceItemStatus(item, 575, "2026-06-01")).toBe("due_soon");
    expect(serviceItemStatus(item, 600, "2026-06-01")).toBe("due_now");
    expect(serviceItemStatus(item, 601, "2026-06-01")).toBe("overdue");
    expect(serviceItemWindow(item, 550, "2026-06-01")).toBe("ok");
    expect(serviceItemWindow(item, 590, "2026-06-01")).toBe("due_soon");
    expect(serviceItemWindow(item, 601, "2026-06-01")).toBe("overdue");
    expect(serviceItemStatus(service({ intervalHours: 100 }), 500, "2026-06-01")).toBe("needs_setup");
  });

  it("treats a date due today as due now and a past date as overdue", () => {
    const item = service({ intervalDays: 30, lastServiceDate: "2026-01-01" });
    expect(serviceItemWindow(item, 0, "2026-01-20")).toBe("ok");
    expect(serviceItemStatus(item, 0, "2026-01-31")).toBe("due_now");
    expect(serviceItemWindow(item, 0, "2026-01-31")).toBe("due_soon");
    expect(serviceItemWindow(item, 0, "2026-02-01")).toBe("overdue");
  });

  it("uses whichever comes first and ignores disabled items", () => {
    const item = service({ intervalHours: 100, intervalDays: 30, lastServiceHours: 500, lastServiceDate: "2026-05-05" });
    expect(serviceItemStatus(item, 510, "2026-06-01")).toBe("due_soon");
    expect(serviceItemStatus({ ...item, enabled: false }, 700, "2026-07-01")).toBe("none");
  });

  it("flags the machine when any service item is due and ignores a blank legacy date", () => {
    const attention = machineAttention(machine({
      nextServiceDue: "",
      serviceItems: [service({ intervalHours: 50, lastServiceHours: 400 })],
    }), "2026-06-01");
    expect(attention.window).toBe("overdue");
    expect(attention.overdueNames).toContain("Oil & filter");
    expect(attention.flags[0]).toContain("Bobcat");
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

  it("parses decimal hours and asks about a big jump", () => {
    expect(parseHourReading("1,250.5")).toBe(1250.5);
    expect(parseHourReading("-1")).toBeNull();
    expect(hourJumpNeedsConfirm(100, 120)).toBe(false);
    expect(hourJumpNeedsConfirm(100, 130)).toBe(true);
  });
});
