import { describe, expect, it } from "vitest";
import type { TimeClockEntry } from "@/types/scrap";
import { assetDueLabel, newYardAsset, openPunches, punchStartedOnEarlierDay, punchesOnYardDay } from "./teamRoster";

const punch = (clockInAt: string): TimeClockEntry => ({
  id: clockInAt,
  userId: "usr-1",
  userName: "Dale",
  clockInAt,
  breakMinutes: 0,
});

describe("team roster dates", () => {
  it("counts punches by the Lancaster day, including older punches that are not today", () => {
    const entries = [
      punch("2026-06-01T15:00:00.000Z"),
      punch("2026-06-02T02:30:00.000Z"),
      punch("2026-06-02T14:00:00.000Z"),
    ];
    // 02:30 UTC is still the previous evening in Lancaster. A UTC date would file it on the wrong day.
    expect(punchesOnYardDay(entries, "2026-06-01")).toHaveLength(2);
    expect(punchesOnYardDay(entries, "2026-06-02")).toHaveLength(1);
    expect(punchesOnYardDay([], "2026-06-02")).toEqual([]);
  });

  it("keeps an open punch from an earlier Lancaster day visible", () => {
    const friday = punch("2026-06-05T14:00:00.000Z");
    const monday = { ...punch("2026-06-08T14:00:00.000Z"), clockOutAt: "2026-06-08T22:00:00.000Z" };
    expect(openPunches([friday, monday])).toEqual([friday]);
    expect(punchStartedOnEarlierDay(friday, "2026-06-08")).toBe(true);
    expect(punchStartedOnEarlierDay(friday, "2026-06-05")).toBe(false);
  });

  it("does not mark a new asset overdue just because it was added", () => {
    const asset = newYardAsset("Forklift", { assetType: "Forklift", meterReading: 40 });
    expect(asset.name).toBe("Forklift");
    expect(asset.assetType).toBe("Forklift");
    expect(asset.meterReading).toBe(40);
    expect(asset.nextServiceDue).toBe("");
    expect(assetDueLabel(asset, "2026-06-01")).toEqual({ overdue: false, dueSoon: false, label: "No service date" });
    expect(assetDueLabel({ nextServiceDue: "2026-06-01" }, "2026-06-01").overdue).toBe(false);
    expect(assetDueLabel({ nextServiceDue: "2026-05-01" }, "2026-06-01").overdue).toBe(true);
  });
});
