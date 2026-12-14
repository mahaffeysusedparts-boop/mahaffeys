import type { EquipmentItem, ServiceItem } from "@/types/scrap";
import { daysBetweenDates, isIsoDate } from "@/utils/certStatus";
import { yardDate } from "@/utils/yardDates";

/** Day-based service uses the fleet's existing 7-day "due soon" window. */
export const SERVICE_DUE_SOON_DAYS = 7;

export const STARTER_SERVICE_NAMES = [
  "Oil & filter",
  "Grease",
  "Air filter",
  "Hydraulic",
  "Fuel filter",
  "Tracks / tires",
] as const;

export const DEFAULT_PREUSE_CHECKLIST = [
  "Walk-around for leaks and damage",
  "Fluid levels",
  "Tires or tracks",
  "Lights and horn",
  "Safety devices and seat belt",
  "Controls respond",
];

export type ServiceWindow = "none" | "ok" | "due_soon" | "overdue";

export function addDays(isoDate: string, days: number): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

export function calendarDay(value: string): string | null {
  if (!value) return null;
  if (isIsoDate(value.slice(0, 10)) && !value.includes("T")) return value.slice(0, 10);
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return null;
  return yardDate(parsed);
}

/** Hour intervals warn inside 10% of the interval, and at least 10 hours. */
export function hourSoonWindow(intervalHours: number): number {
  return Math.max(10, Math.round(intervalHours * 0.1));
}

export function serviceItemWindow(item: ServiceItem, meterReading: number, today: string, thresholdDays = SERVICE_DUE_SOON_DAYS): ServiceWindow {
  let worst: ServiceWindow = "none";
  const rank: Record<ServiceWindow, number> = { none: 0, ok: 1, due_soon: 2, overdue: 3 };
  const raise = (next: ServiceWindow) => {
    if (rank[next] > rank[worst]) worst = next;
  };

  if (item.intervalHours && item.intervalHours > 0) {
    const baseline = item.lastServiceHours ?? meterReading;
    const remaining = baseline + item.intervalHours - meterReading;
    if (remaining <= 0) raise("overdue");
    else if (remaining <= hourSoonWindow(item.intervalHours)) raise("due_soon");
    else raise("ok");
  }

  if (item.intervalDays && item.intervalDays > 0 && item.lastServiceDate && isIsoDate(item.lastServiceDate) && isIsoDate(today)) {
    const due = addDays(item.lastServiceDate, item.intervalDays);
    const days = daysBetweenDates(today, due);
    if (days < 0) raise("overdue");
    else if (days <= thresholdDays) raise("due_soon");
    else raise("ok");
  }

  return worst;
}

export function legacyDueWindow(nextServiceDue: string | undefined, today: string, thresholdDays = SERVICE_DUE_SOON_DAYS): ServiceWindow {
  const due = nextServiceDue ? calendarDay(nextServiceDue) : null;
  if (!due || !isIsoDate(today)) return "none";
  const days = daysBetweenDates(today, due);
  if (days < 0) return "overdue";
  if (days <= thresholdDays) return "due_soon";
  return "ok";
}

export interface MachineAttention {
  window: ServiceWindow;
  failedPreUseCheck: boolean;
  overdueNames: string[];
  dueSoonNames: string[];
}

export function machineAttention(item: EquipmentItem, today: string, thresholdDays = SERVICE_DUE_SOON_DAYS): MachineAttention {
  const overdueNames: string[] = [];
  const dueSoonNames: string[] = [];
  for (const service of item.serviceItems ?? []) {
    const window = serviceItemWindow(service, item.meterReading ?? 0, today, thresholdDays);
    if (window === "overdue") overdueNames.push(service.name);
    else if (window === "due_soon") dueSoonNames.push(service.name);
  }
  const legacy = legacyDueWindow(item.nextServiceDue, today, thresholdDays);
  if (legacy === "overdue") overdueNames.push("Service date");
  else if (legacy === "due_soon") dueSoonNames.push("Service date");
  const window: ServiceWindow = overdueNames.length ? "overdue" : dueSoonNames.length ? "due_soon" : "ok";
  return {
    window,
    failedPreUseCheck: item.failedPreUseCheck === true,
    overdueNames,
    dueSoonNames,
  };
}

export function starterServiceItems(meterReading: number, today: string): ServiceItem[] {
  return STARTER_SERVICE_NAMES.map((name, index) => ({
    id: `svc-${index + 1}`,
    name,
    lastServiceHours: meterReading,
    lastServiceDate: today,
  }));
}

export function checklistLines(value: string): string[] {
  return value.split("\n").map((line) => line.trim()).filter(Boolean).slice(0, 20);
}

export function machineChecklist(item: Pick<EquipmentItem, "preUseChecklist">): string[] {
  const lines = (item.preUseChecklist ?? []).map((line) => line.trim()).filter(Boolean);
  return lines.length ? lines : DEFAULT_PREUSE_CHECKLIST;
}

export function gradePreUseCheck(labels: string[], submitted: Array<{ label?: string; passed?: boolean }>): { items: Array<{ label: string; passed: boolean }>; failed: boolean; summary: string; error: string | null } {
  const answers = new Map(submitted.map((item) => [String(item.label ?? "").trim(), item.passed === true]));
  if (labels.some((label) => !answers.has(label))) return { items: [], failed: true, summary: "", error: "Answer every item on the checklist." };
  const items = labels.map((label) => ({ label, passed: answers.get(label) === true }));
  const failedLabels = items.filter((item) => !item.passed).map((item) => item.label);
  return { items, failed: failedLabels.length > 0, summary: failedLabels.join(", "), error: null };
}

export function applyMachineCheck(equipment: EquipmentItem[], equipmentId: string, result: { hourReading: number; failed: boolean; summary: string }): EquipmentItem[] {
  return equipment.map((item) => {
    if (item.id !== equipmentId) return item;
    const next: EquipmentItem = { ...item, meterReading: result.hourReading };
    if (result.failed) {
      return { ...next, failedPreUseCheck: true, failedPreUseSummary: result.summary, status: "Down for service", downReason: "pre_use_check" };
    }
    const cleared: EquipmentItem = { ...next, failedPreUseCheck: false, failedPreUseSummary: undefined };
    if (cleared.downReason === "pre_use_check") {
      cleared.status = "Active";
      cleared.downReason = undefined;
    }
    return cleared;
  });
}
