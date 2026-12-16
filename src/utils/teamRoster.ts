import type { EquipmentItem, TimeClockEntry } from "@/types/scrap";
import { yardDate } from "@/utils/yardDates";

export function yardToday(now = new Date()): string {
  return yardDate(now);
}

export function punchesOnYardDay(entries: TimeClockEntry[], day = yardToday()): TimeClockEntry[] {
  return entries.filter((entry) => yardDate(entry.clockInAt) === day);
}

export function openPunches(entries: TimeClockEntry[]): TimeClockEntry[] {
  return entries.filter((entry) => !entry.clockOutAt);
}

export function punchStartedOnEarlierDay(entry: Pick<TimeClockEntry, "clockInAt">, today = yardToday()): boolean {
  return yardDate(entry.clockInAt) !== today;
}

/** A new asset has a name and an hour meter. It is not due until someone sets a service date. */
export function newYardAsset(name: string, extras: { assetType?: string; meterReading?: number; id?: string } = {}): EquipmentItem {
  const meterReading = Number.isFinite(extras.meterReading) ? Number(extras.meterReading) : 0;
  return {
    id: extras.id || `eq-${Date.now()}`,
    name: name.trim(),
    assetType: extras.assetType?.trim() || "Yard equipment",
    meterLabel: "Hours",
    meterReading,
    nextServiceDue: "",
    status: "Active",
    serviceItems: [],
  };
}

export function assetDueLabel(item: Pick<EquipmentItem, "nextServiceDue">, today: string): { overdue: boolean; dueSoon: boolean; label: string } {
  const due = item.nextServiceDue?.slice(0, 10) ?? "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(due)) return { overdue: false, dueSoon: false, label: "No service date" };
  if (due < today) return { overdue: true, dueSoon: false, label: "Service overdue" };
  if (due === today) return { overdue: false, dueSoon: true, label: "Due today" };
  return { overdue: false, dueSoon: false, label: `Due ${due}` };
}
