import type { EquipmentItem } from "@/types/scrap";
import { listDueServices } from "@/utils/fleetDue";
import { machineAttention } from "@/utils/serviceSchedule";

export interface AlertCert {
  employeeName: string;
  typeName: string;
  expiresOn: string;
  window: "due_soon" | "overdue";
}

export interface YardAlertSummary {
  overdueCerts: AlertCert[];
  dueSoonCerts: AlertCert[];
  overdueMachines: string[];
  dueSoonMachines: string[];
  dueServices: string[];
}

export function summarizeYardAlerts(certs: AlertCert[], equipment: EquipmentItem[], today: string): YardAlertSummary {
  const overdueCerts = certs.filter((cert) => cert.window === "overdue");
  const dueSoonCerts = certs.filter((cert) => cert.window === "due_soon");
  const overdueMachines: string[] = [];
  const dueSoonMachines: string[] = [];
  for (const item of equipment) {
    if (item.status === "Retired") continue;
    const attention = machineAttention(item, today);
    if (attention.window === "overdue") overdueMachines.push(item.name);
    else if (attention.window === "due_soon") dueSoonMachines.push(item.name);
  }
  const dueServices = listDueServices(equipment, today).map((row) => row.label);
  return { overdueCerts, dueSoonCerts, overdueMachines, dueSoonMachines, dueServices };
}

export function yardAlertCopy(summary: YardAlertSummary): { title: string; body: string; url: string } | null {
  const parts: string[] = [];
  if (summary.overdueCerts.length) parts.push(`${summary.overdueCerts.length} certification${summary.overdueCerts.length === 1 ? "" : "s"} overdue`);
  if (summary.dueSoonCerts.length) parts.push(`${summary.dueSoonCerts.length} certification${summary.dueSoonCerts.length === 1 ? "" : "s"} due within 30 days`);
  if (summary.overdueMachines.length) parts.push(`${summary.overdueMachines.length} machine service overdue`);
  if (summary.dueSoonMachines.length) parts.push(`${summary.dueSoonMachines.length} machine service due soon`);
  if (!parts.length) return null;
  const names = [...summary.overdueCerts, ...summary.dueSoonCerts].slice(0, 3).map((cert) => `${cert.employeeName} ${cert.typeName}`);
  const machines = summary.dueServices.length ? summary.dueServices.slice(0, 3) : [...summary.overdueMachines, ...summary.dueSoonMachines].slice(0, 3);
  const detail = [...names, ...machines].join(", ");
  const certs = summary.overdueCerts.length + summary.dueSoonCerts.length > 0;
  return {
    title: summary.overdueCerts.length || summary.overdueMachines.length ? "Yard items overdue" : "Yard items due soon",
    body: detail ? `${parts.join(". ")}. ${detail}.` : `${parts.join(". ")}.`,
    url: certs ? "/team" : "/fleet",
  };
}
