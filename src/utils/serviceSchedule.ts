import type { EquipmentItem, ServiceItem } from "@/types/scrap";
import { daysBetweenDates, isIsoDate } from "@/utils/certStatus";
import { yardDate } from "@/utils/yardDates";

/** Day-based service uses the fleet's existing 7-day "due soon" window. */
export const SERVICE_DUE_SOON_DAYS = 7;
/** Hour-based service warns inside 25 hours. */
export const SERVICE_DUE_SOON_HOURS = 25;
/** A jump larger than this asks the operator to confirm the reading. */
export const HOUR_JUMP_CONFIRM = 25;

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
export type ServiceStatus = "none" | "ok" | "due_soon" | "due_now" | "overdue" | "needs_setup";

const STATUS_RANK: Record<ServiceStatus, number> = {
  none: 0,
  ok: 1,
  due_soon: 2,
  due_now: 3,
  needs_setup: 4,
  overdue: 5,
};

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

/** Kept for older callers. Hour warnings now use a flat 25-hour window. */
export function hourSoonWindow(_intervalHours: number): number {
  return SERVICE_DUE_SOON_HOURS;
}

export function serviceItemEnabled(item: ServiceItem): boolean {
  return item.enabled !== false;
}

export interface ServiceDueDetail {
  status: ServiceStatus;
  hoursLeft: number | null;
  daysLeft: number | null;
}

export function serviceItemDue(item: ServiceItem, meterReading: number, today: string, thresholdDays = SERVICE_DUE_SOON_DAYS): ServiceDueDetail {
  if (!serviceItemEnabled(item)) return { status: "none", hoursLeft: null, daysLeft: null };

  const hourInterval = item.intervalHours && item.intervalHours > 0 ? item.intervalHours : null;
  const dayInterval = item.intervalDays && item.intervalDays > 0 ? item.intervalDays : null;
  if (!hourInterval && !dayInterval) return { status: "none", hoursLeft: null, daysLeft: null };

  const hoursUnknown = Boolean(hourInterval) && (item.lastServiceUnknown === true || item.lastServiceHours == null);
  const daysUnknown = Boolean(dayInterval) && (item.lastServiceUnknown === true || !item.lastServiceDate || !isIsoDate(item.lastServiceDate));
  if ((hourInterval && hoursUnknown && (!dayInterval || daysUnknown)) || (dayInterval && daysUnknown && (!hourInterval || hoursUnknown))) {
    return { status: "needs_setup", hoursLeft: null, daysLeft: null };
  }

  let worst: ServiceStatus = "none";
  const raise = (next: ServiceStatus) => {
    if (STATUS_RANK[next] > STATUS_RANK[worst]) worst = next;
  };

  let hoursLeft: number | null = null;
  if (hourInterval && !hoursUnknown) {
    hoursLeft = (item.lastServiceHours ?? 0) + hourInterval - meterReading;
    if (hoursLeft < 0) raise("overdue");
    else if (hoursLeft === 0) raise("due_now");
    else if (hoursLeft <= SERVICE_DUE_SOON_HOURS) raise("due_soon");
    else raise("ok");
  } else if (hourInterval && hoursUnknown) {
    raise("needs_setup");
  }

  let daysLeft: number | null = null;
  if (dayInterval && !daysUnknown && item.lastServiceDate && isIsoDate(today)) {
    const due = addDays(item.lastServiceDate, dayInterval);
    daysLeft = daysBetweenDates(today, due);
    if (daysLeft < 0) raise("overdue");
    else if (daysLeft === 0) raise("due_now");
    else if (daysLeft <= thresholdDays) raise("due_soon");
    else raise("ok");
  } else if (dayInterval && daysUnknown) {
    raise("needs_setup");
  }

  return { status: worst, hoursLeft, daysLeft };
}

export function serviceItemStatus(item: ServiceItem, meterReading: number, today: string, thresholdDays = SERVICE_DUE_SOON_DAYS): ServiceStatus {
  return serviceItemDue(item, meterReading, today, thresholdDays).status;
}

export function serviceItemWindow(item: ServiceItem, meterReading: number, today: string, thresholdDays = SERVICE_DUE_SOON_DAYS): ServiceWindow {
  const status = serviceItemStatus(item, meterReading, today, thresholdDays);
  if (status === "overdue" || status === "needs_setup") return "overdue";
  if (status === "due_soon" || status === "due_now") return "due_soon";
  if (status === "ok") return "ok";
  return "none";
}

export function formatServiceFlag(machineName: string, serviceName: string, detail: ServiceDueDetail): string {
  if (detail.status === "needs_setup") return `${machineName}: ${serviceName} needs setup`;
  if (detail.status === "overdue") {
    if (detail.hoursLeft != null && detail.hoursLeft < 0) return `${machineName}: ${serviceName} overdue by ${Math.abs(detail.hoursLeft)} hours`;
    if (detail.daysLeft != null && detail.daysLeft < 0) return `${machineName}: ${serviceName} overdue by ${Math.abs(detail.daysLeft)} days`;
    return `${machineName}: ${serviceName} overdue`;
  }
  if (detail.status === "due_now") return `${machineName}: ${serviceName} due now`;
  if (detail.hoursLeft != null && (detail.daysLeft == null || detail.hoursLeft <= detail.daysLeft * 8)) {
    return `${machineName}: ${serviceName} in ${detail.hoursLeft} hours`;
  }
  if (detail.daysLeft != null) return `${machineName}: ${serviceName} in ${detail.daysLeft} days`;
  return `${machineName}: ${serviceName}`;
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
  dueNowNames: string[];
  needsSetupNames: string[];
  flags: string[];
}

export function machineAttention(item: EquipmentItem, today: string, thresholdDays = SERVICE_DUE_SOON_DAYS): MachineAttention {
  const overdueNames: string[] = [];
  const dueSoonNames: string[] = [];
  const dueNowNames: string[] = [];
  const needsSetupNames: string[] = [];
  const flags: string[] = [];
  for (const service of item.serviceItems ?? []) {
    const detail = serviceItemDue(service, item.meterReading ?? 0, today, thresholdDays);
    if (detail.status === "overdue") {
      overdueNames.push(service.name);
      flags.push(formatServiceFlag(item.name, service.name, detail));
    } else if (detail.status === "needs_setup") {
      needsSetupNames.push(service.name);
      flags.push(formatServiceFlag(item.name, service.name, detail));
    } else if (detail.status === "due_now") {
      dueNowNames.push(service.name);
      flags.push(formatServiceFlag(item.name, service.name, detail));
    } else if (detail.status === "due_soon") {
      dueSoonNames.push(service.name);
      flags.push(formatServiceFlag(item.name, service.name, detail));
    }
  }
  const legacy = legacyDueWindow(item.nextServiceDue, today, thresholdDays);
  if (legacy === "overdue") overdueNames.push("Service date");
  else if (legacy === "due_soon") dueSoonNames.push("Service date");
  const window: ServiceWindow = overdueNames.length || needsSetupNames.length
    ? "overdue"
    : dueSoonNames.length || dueNowNames.length
      ? "due_soon"
      : "ok";
  return {
    window,
    failedPreUseCheck: item.failedPreUseCheck === true,
    overdueNames,
    dueSoonNames,
    dueNowNames,
    needsSetupNames,
    flags,
  };
}

export function nextServiceSummary(item: EquipmentItem, today: string): { name: string; status: ServiceStatus; label: string } | null {
  let best: { name: string; status: ServiceStatus; label: string; rank: number; remaining: number } | null = null;
  for (const service of item.serviceItems ?? []) {
    const detail = serviceItemDue(service, item.meterReading ?? 0, today);
    if (detail.status === "none" || detail.status === "ok") continue;
    const remaining = detail.hoursLeft ?? (detail.daysLeft != null ? detail.daysLeft * 8 : 0);
    const rank = STATUS_RANK[detail.status];
    if (!best || rank > best.rank || (rank === best.rank && remaining < best.remaining)) {
      best = { name: service.name, status: detail.status, label: formatServiceFlag(item.name, service.name, detail), rank, remaining };
    }
  }
  if (best) return { name: best.name, status: best.status, label: best.label };
  for (const service of item.serviceItems ?? []) {
    const detail = serviceItemDue(service, item.meterReading ?? 0, today);
    if (detail.status !== "ok") continue;
    const remaining = detail.hoursLeft ?? (detail.daysLeft != null ? detail.daysLeft * 8 : Number.POSITIVE_INFINITY);
    if (!best || remaining < best.remaining) {
      best = { name: service.name, status: "ok", label: formatServiceFlag(item.name, service.name, detail), rank: 1, remaining };
    }
  }
  return best ? { name: best.name, status: best.status, label: best.label } : null;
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

export function parseHourReading(value: unknown): number | null {
  const reading = typeof value === "number" ? value : Number(String(value ?? "").replace(/,/g, "").trim());
  if (!Number.isFinite(reading) || reading < 0 || reading > 1_000_000) return null;
  return Math.round(reading * 10) / 10;
}

export function hourJumpNeedsConfirm(previous: number, next: number): boolean {
  return next - previous > HOUR_JUMP_CONFIRM;
}

export function hoursAreStale(lastHourReadingAt: string | undefined, today: string, staleDays = 7): boolean {
  if (!lastHourReadingAt) return true;
  const day = calendarDay(lastHourReadingAt);
  if (!day || !isIsoDate(today)) return true;
  return daysBetweenDates(day, today) >= staleDays;
}
