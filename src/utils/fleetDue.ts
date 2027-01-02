import type { EquipmentItem } from "@/types/scrap";
import { formatServiceFlag, serviceItemDue, type ServiceStatus } from "@/utils/serviceSchedule";

export interface DueServiceRow {
  equipmentId: string;
  machine: string;
  serviceId: string;
  service: string;
  status: ServiceStatus;
  hoursLeft: number | null;
  daysLeft: number | null;
  label: string;
}

const DUE_STATUSES = new Set<ServiceStatus>(["overdue", "due_now", "due_soon", "needs_setup"]);

const STATUS_ORDER: Record<string, number> = {
  overdue: 0,
  needs_setup: 1,
  due_now: 2,
  due_soon: 3,
};

/** Due, overdue, and needs-setup services. Overdue items come first. */
export function listDueServices(equipment: EquipmentItem[], today: string): DueServiceRow[] {
  const rows: DueServiceRow[] = [];
  for (const machine of equipment) {
    if (machine.status === "Retired") continue;
    for (const service of machine.serviceItems ?? []) {
      const detail = serviceItemDue(service, machine.meterReading ?? 0, today);
      if (!DUE_STATUSES.has(detail.status)) continue;
      rows.push({
        equipmentId: machine.id,
        machine: machine.name,
        serviceId: service.id,
        service: service.name,
        status: detail.status,
        hoursLeft: detail.hoursLeft,
        daysLeft: detail.daysLeft,
        label: formatServiceFlag(machine.name, service.name, detail),
      });
    }
  }
  return rows.sort((a, b) => (STATUS_ORDER[a.status] ?? 9) - (STATUS_ORDER[b.status] ?? 9) || a.machine.localeCompare(b.machine) || a.service.localeCompare(b.service));
}
