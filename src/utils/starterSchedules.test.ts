import { describe, expect, it } from "vitest";
import type { EquipmentItem } from "@/types/scrap";
import { applyStarterSchedule, BOBCAT_STARTER_SCHEDULE, CAT_STARTER_SCHEDULE, DEERE_STARTER_SCHEDULE, yardMachineKind } from "./starterSchedules";

const machine = (overrides: Partial<EquipmentItem>): EquipmentItem => ({
  id: "eq-1",
  name: "Machine",
  assetType: "Yard equipment",
  meterLabel: "Hours",
  meterReading: 800,
  ...overrides,
});

describe("starter schedules", () => {
  it("matches the three yard machines without changing their hours", () => {
    expect(yardMachineKind(machine({ name: "Bobcat T595" }))).toBe("bobcat");
    expect(yardMachineKind(machine({ name: "Track hoe", model: "350G LC" }))).toBe("track_hoe");
    expect(yardMachineKind(machine({ name: "Front End Loader", model: "IT28B" }))).toBe("front_end_loader");
    const seeded = applyStarterSchedule(machine({ name: "Bobcat T595", meterReading: 812.5 }));
    expect(seeded.meterReading).toBe(812.5);
    expect(seeded.scheduleSeeded).toBe(true);
    expect(seeded.serviceItems?.some((item) => item.id === "bobcat-oil-100" && item.intervalHours === 100)).toBe(true);
  });

  it("leaves uncertain items disabled and keeps a later reseed from rewriting the list", () => {
    expect(DEERE_STARTER_SCHEDULE.find((item) => item.id === "deere-tool-pivots")?.enabled).toBe(false);
    expect(CAT_STARTER_SCHEDULE.find((item) => item.id === "cat-fuel-filters")?.enabled).toBe(false);
    expect(BOBCAT_STARTER_SCHEDULE.find((item) => item.id === "bobcat-oil-100")?.intervalHours).toBe(100);
    const first = applyStarterSchedule(machine({ name: "Track hoe" }));
    const second = applyStarterSchedule({ ...first, serviceItems: [{ id: "custom", name: "Custom" }] });
    expect(second.serviceItems).toEqual([{ id: "custom", name: "Custom" }]);
  });
});
