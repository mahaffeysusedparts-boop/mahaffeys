import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Navbar } from "@/components/layout/Navbar";
import { LogHoursDialog } from "@/components/fleet/LogHoursDialog";
import { LogServiceDialog } from "@/components/fleet/LogServiceDialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useAuth } from "@/context/AuthContext";
import { fleetHoursService } from "@/services/fleetHoursService";
import { learnService } from "@/services/learnService";
import { storageService } from "@/services/storageService";
import type { EquipmentItem, ServiceItem } from "@/types/scrap";
import { calendarDay, hoursAreStale, machineAttention, serviceItemDue } from "@/utils/serviceSchedule";
import { yardDate } from "@/utils/yardDates";

const STATUS_LABEL: Record<string, string> = {
  ok: "OK",
  due_soon: "Due soon",
  due_now: "Due now",
  overdue: "Overdue",
  needs_setup: "Needs setup",
  none: "Off",
};

export default function MachinePage() {
  const { equipmentId = "" } = useParams();
  const { isAdmin } = useAuth();
  const today = yardDate(new Date());
  const [equipment, setEquipment] = useState(() => storageService.getEquipment());
  const [logs, setLogs] = useState(() => storageService.getMaintenanceLogs());
  const [hoursOpen, setHoursOpen] = useState(false);
  const [serviceOpen, setServiceOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<ServiceItem[]>([]);
  const machine = equipment.find((item) => item.id === equipmentId) ?? null;
  const readings = useQuery({ queryKey: ["fleet-hours", equipmentId], queryFn: () => fleetHoursService.readings(equipmentId), enabled: Boolean(equipmentId) });
  const guides = useQuery({ queryKey: ["learn-resources"], queryFn: () => learnService.list(), retry: false });
  const titles = new Map((guides.data?.resources ?? []).map((guide) => [guide.id, guide.title]));

  useEffect(() => storageService.subscribe("mahaffeys_equipment", () => setEquipment(storageService.getEquipment())), []);
  useEffect(() => storageService.subscribe("mahaffeys_maintenance_logs", () => setLogs(storageService.getMaintenanceLogs())), []);
  useEffect(() => { if (machine) setDraft(machine.serviceItems ?? []); }, [machine]);

  if (!machine) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100">
        <Navbar />
        <main className="mx-auto max-w-4xl px-4 py-6">
          <p>That machine is not on the fleet list.</p>
          <Link className="text-emerald-300 underline" to="/fleet">Back to Fleet & Tools</Link>
        </main>
      </div>
    );
  }

  const attention = machineAttention(machine, today);
  const machineLogs = logs.filter((log) => log.equipmentId === machine.id).sort((a, b) => (b.completedAt || "").localeCompare(a.completedAt || ""));

  const saveSchedule = async () => {
    try {
      await fleetHoursService.saveSchedule({ equipmentId: machine.id, serviceItems: draft, learnResourceIds: machine.learnResourceIds });
      toast.success("Schedule saved.");
      setEditing(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save the schedule.");
    }
  };

  const setup = async (service: ServiceItem, hours: string, date: string) => {
    try {
      await fleetHoursService.setupLastService({
        equipmentId: machine.id,
        serviceId: service.id,
        lastServiceHours: hours === "" ? undefined : Number(hours),
        lastServiceDate: date || undefined,
      });
      toast.success("Last service saved.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save the last service.");
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <Navbar />
      <main className="mx-auto max-w-4xl space-y-6 px-4 py-6">
        <Link to="/fleet" className="text-sm text-emerald-300 underline">Fleet & Tools</Link>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold">{machine.name}</h1>
            <p className="text-slate-400">{[machine.make, machine.model, machine.year, machine.serialOrVin].filter(Boolean).join(" · ")}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button className="h-12" onClick={() => setHoursOpen(true)}>Log hours</Button>
            <Button className="h-12" variant="secondary" onClick={() => setServiceOpen(true)}>Log service</Button>
            {isAdmin && <Button variant="outline" onClick={() => setEditing((value) => !value)}>{editing ? "Close editor" : "Edit schedule"}</Button>}
          </div>
        </div>

        <section className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
          <p className="text-3xl font-black">{machine.meterReading} <span className="text-base font-medium text-slate-400">{machine.meterLabel || "hours"}</span></p>
          <p className="text-sm text-slate-400">
            {machine.lastHourReadingAt ? `Last hours entered ${calendarDay(machine.lastHourReadingAt) ?? machine.lastHourReadingAt.slice(0, 10)}${machine.lastHourReadingBy ? ` by ${machine.lastHourReadingBy}` : ""}` : "No hour-book entry yet"}
            {hoursAreStale(machine.lastHourReadingAt, today) ? ". Date reminders still run from the last reading." : ""}
          </p>
          {attention.flags.map((flag) => <p key={flag} className="mt-2 text-sm font-semibold text-amber-100">{flag}</p>)}
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold">Manuals</h2>
          {(machine.learnResourceIds ?? []).length === 0 && <p className="text-sm text-slate-400">No Learn documents linked yet.</p>}
          {(machine.learnResourceIds ?? []).map((id) => (
            <a key={id} className="block text-emerald-300 underline" href={`/learn/${id}`}>{titles.get(id) || "Learn document"}</a>
          ))}
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-semibold">Service schedule</h2>
          {(editing ? draft : machine.serviceItems ?? []).map((service) => {
            const detail = serviceItemDue(service, machine.meterReading ?? 0, today);
            return (
              <div key={service.id} className="rounded-xl border border-slate-800 bg-slate-900 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-medium">{service.name}</p>
                  <Badge variant={detail.status === "overdue" || detail.status === "needs_setup" ? "destructive" : "secondary"}>{STATUS_LABEL[detail.status]}</Badge>
                </div>
                <p className="text-xs text-slate-400">
                  {service.intervalHours ? `${service.intervalHours} hours` : "No hour interval"}
                  {service.intervalDays ? ` · ${service.intervalDays} days` : ""}
                  {service.enabled === false ? " · disabled" : ""}
                </p>
                {service.sourceUrl && <a className="text-xs text-emerald-300 underline" href={service.sourceUrl} target="_blank" rel="noreferrer">{service.sourceNote || "Source"}</a>}
                {isAdmin && service.enabled !== false && (service.lastServiceUnknown || detail.status === "needs_setup") && (
                  <LastServiceSetup service={service} onSave={setup} />
                )}
                {editing && isAdmin && (
                  <div className="mt-3 grid gap-2 md:grid-cols-2">
                    <Input value={service.name} onChange={(event) => setDraft((current) => current.map((item) => item.id === service.id ? { ...item, name: event.target.value } : item))} />
                    <div className="flex items-center gap-2">
                      <Switch checked={service.enabled !== false} onCheckedChange={(value) => setDraft((current) => current.map((item) => item.id === service.id ? { ...item, enabled: value } : item))} />
                      <span className="text-sm">Enabled</span>
                    </div>
                    <Input type="number" placeholder="Hours" value={service.intervalHours ?? ""} onChange={(event) => setDraft((current) => current.map((item) => item.id === service.id ? { ...item, intervalHours: event.target.value === "" ? undefined : Number(event.target.value) } : item))} />
                    <Input type="number" placeholder="Days" value={service.intervalDays ?? ""} onChange={(event) => setDraft((current) => current.map((item) => item.id === service.id ? { ...item, intervalDays: event.target.value === "" ? undefined : Number(event.target.value) } : item))} />
                    <Input className="md:col-span-2" placeholder="Manual or source link" value={service.sourceUrl ?? ""} onChange={(event) => setDraft((current) => current.map((item) => item.id === service.id ? { ...item, sourceUrl: event.target.value } : item))} />
                  </div>
                )}
              </div>
            );
          })}
          {editing && isAdmin && (
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setDraft((current) => [...current, { id: `svc-${Date.now()}`, name: "Service", enabled: true, lastServiceUnknown: true }])}>Add service</Button>
              <Button onClick={saveSchedule}>Save schedule</Button>
            </div>
          )}
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold">Hour history</h2>
          {(readings.data?.readings ?? []).map((reading) => (
            <div key={reading.id} className={`rounded-lg border border-slate-800 p-3 text-sm ${reading.voided ? "opacity-60" : ""}`}>
              <p className="font-medium">{reading.reading} hours · {reading.source.replace("_", " ")}</p>
              <p className="text-slate-400">{reading.recordedAt.slice(0, 16).replace("T", " ")} · {reading.recordedByName || "Unknown"}{reading.reason ? ` · ${reading.reason}` : ""}{reading.voided ? " · voided" : ""}</p>
              {isAdmin && !reading.voided && (
                <Button variant="ghost" size="sm" onClick={async () => {
                  const reason = window.prompt("Reason for voiding this reading?");
                  if (!reason) return;
                  try {
                    await fleetHoursService.voidHours({ id: reading.id, reason });
                    readings.refetch();
                  } catch (error) {
                    toast.error(error instanceof Error ? error.message : "Could not void the reading.");
                  }
                }}>Void</Button>
              )}
            </div>
          ))}
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold">Service history</h2>
          {machineLogs.map((log) => (
            <div key={log.id} className={`rounded-lg border border-slate-800 p-3 text-sm ${log.voided ? "opacity-60" : ""}`}>
              <p className="font-medium">{log.completedAt?.slice(0, 10)} · {log.meterReading ?? "—"} hours</p>
              <p>{(log.serviceItemIds ?? (log.serviceItemId ? [log.serviceItemId] : [])).map((id) => machine.serviceItems?.find((item) => item.id === id)?.name || id).join(", ") || log.taskType || "Repair"}</p>
              <p className="text-slate-400">{log.performedBy || log.recordedBy || "—"}{log.cost != null ? ` · $${log.cost.toFixed(2)}` : ""}{log.voided ? " · voided" : ""}</p>
              {log.notes && <p>{log.notes}</p>}
              {(log.parts ?? []).map((part, index) => <p key={index} className="text-slate-400">{part.qty} × {part.description} {part.partNumber}</p>)}
              {(log.photoIds ?? []).map((photoId) => <a key={photoId} className="text-emerald-300 underline" href={fleetHoursService.photoUrl(photoId)} target="_blank" rel="noreferrer">Photo</a>)}
              {isAdmin && !log.voided && (
                <Button variant="ghost" size="sm" onClick={async () => {
                  const reason = window.prompt("Reason for voiding this service entry?");
                  if (!reason) return;
                  try {
                    await fleetHoursService.voidService({ id: log.id, reason });
                  } catch (error) {
                    toast.error(error instanceof Error ? error.message : "Could not void the entry.");
                  }
                }}>Void</Button>
              )}
            </div>
          ))}
        </section>
      </main>
      <LogHoursDialog equipment={machine} open={hoursOpen} onOpenChange={setHoursOpen} onSaved={() => readings.refetch()} />
      <LogServiceDialog key={`${machine.id}-${serviceOpen}`} equipment={machine} open={serviceOpen} onOpenChange={setServiceOpen} onSaved={() => undefined} />
    </div>
  );
}

function LastServiceSetup({ service, onSave }: { service: ServiceItem; onSave: (service: ServiceItem, hours: string, date: string) => void }) {
  const [hours, setHours] = useState("");
  const [date, setDate] = useState("");
  return (
    <div className="mt-3 grid gap-2 rounded-lg bg-slate-950 p-3 md:grid-cols-3">
      <div>
        <Label>Last hours</Label>
        <Input value={hours} onChange={(event) => setHours(event.target.value)} />
      </div>
      <div>
        <Label>Last date</Label>
        <Input type="date" value={date} onChange={(event) => setDate(event.target.value)} />
      </div>
      <div className="flex items-end">
        <Button className="w-full" onClick={() => onSave(service, hours, date)}>Save last service</Button>
      </div>
    </div>
  );
}
