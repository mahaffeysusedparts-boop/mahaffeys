import { describe, expect, it } from "vitest";
import type { MaintenanceLogEntry, ServiceItem } from "@/types/scrap";
import { applyCheckedServices, rebuildServiceHistory, serviceEntryIsNewer } from "./serviceApply";

const oil: ServiceItem = { id: "oil", name: "Engine oil", intervalHours: 100, lastServiceHours: 500, lastServiceDate: "2026-05-01" };
const grease: ServiceItem = { id: "grease", name: "Grease", intervalHours: 50, lastServiceHours: 500, lastServiceDate: "2026-05-01" };

describe("service logging", () => {
  it("resets only the checked services", () => {
    const next = applyCheckedServices([oil, grease], ["oil"], 560, "2026-06-01");
    expect(next[0].lastServiceHours).toBe(560);
    expect(next[1].lastServiceHours).toBe(500);
  });

  it("does not let an older backfill roll a newer service back", () => {
    expect(serviceEntryIsNewer(oil, 480, "2026-04-01")).toBe(false);
    const next = applyCheckedServices([oil], ["oil"], 480, "2026-04-01");
    expect(next[0].lastServiceHours).toBe(500);
    expect(next[0].lastServiceDate).toBe("2026-05-01");
  });

  it("rebuilds last service from remaining logs after a void", () => {
    const logs: MaintenanceLogEntry[] = [
      { id: "a", equipmentId: "eq", completedAt: "2026-04-01", notes: "", meterReading: 480, serviceItemIds: ["oil"] },
      { id: "b", equipmentId: "eq", completedAt: "2026-05-01", notes: "", meterReading: 500, serviceItemIds: ["oil"], voided: true },
    ];
    const rebuilt = rebuildServiceHistory([{ ...oil, lastServiceHours: 500, lastServiceDate: "2026-05-01" }], logs, "eq");
    expect(rebuilt[0].lastServiceHours).toBe(480);
    expect(rebuilt[0].lastServiceDate).toBe("2026-04-01");
  });
});
