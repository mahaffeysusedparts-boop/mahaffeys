import type { MaintenanceLogEntry, ServiceItem } from "@/types/scrap";

function serviceDate(log: Pick<MaintenanceLogEntry, "completedAt">): string {
  return (log.completedAt || "").slice(0, 10);
}

/** True when this service entry is newer than the last recorded service for the item. */
export function serviceEntryIsNewer(item: ServiceItem, hours: number | undefined, date: string): boolean {
  if (item.lastServiceUnknown || (item.lastServiceHours == null && !item.lastServiceDate)) return true;
  if (item.lastServiceDate && date < item.lastServiceDate) return false;
  if (item.lastServiceDate && date > item.lastServiceDate) return true;
  if (item.lastServiceHours != null && hours != null && hours < item.lastServiceHours) return false;
  return true;
}

export function applyCheckedServices(items: ServiceItem[], checkedIds: string[], hours: number | undefined, date: string): ServiceItem[] {
  const checked = new Set(checkedIds);
  return items.map((item) => {
    if (!checked.has(item.id)) return item;
    if (!serviceEntryIsNewer(item, hours, date)) return item;
    return {
      ...item,
      lastServiceHours: hours ?? item.lastServiceHours,
      lastServiceDate: date,
      lastServiceUnknown: false,
    };
  });
}

export function checkedServiceIds(log: MaintenanceLogEntry): string[] {
  if (log.serviceItemIds?.length) return log.serviceItemIds;
  return log.serviceItemId ? [log.serviceItemId] : [];
}

/** Rebuild last-service stamps from remaining non-voided logs. */
export function rebuildServiceHistory(items: ServiceItem[], logs: MaintenanceLogEntry[], equipmentId: string): ServiceItem[] {
  const relevant = logs
    .filter((log) => log.equipmentId === equipmentId && !log.voided)
    .sort((a, b) => serviceDate(a).localeCompare(serviceDate(b)) || (a.meterReading ?? 0) - (b.meterReading ?? 0));
  return items.map((item) => {
    let next = { ...item, lastServiceHours: undefined as number | undefined, lastServiceDate: undefined as string | undefined, lastServiceUnknown: true };
    for (const log of relevant) {
      if (!checkedServiceIds(log).includes(item.id)) continue;
      next = {
        ...next,
        lastServiceHours: log.meterReading ?? next.lastServiceHours,
        lastServiceDate: serviceDate(log),
        lastServiceUnknown: false,
      };
    }
    if (next.lastServiceUnknown && (item.lastServiceHours != null || item.lastServiceDate) && !item.lastServiceUnknown) {
      return item;
    }
    return next;
  });
}
