import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ApiError } from "@/services/apiClient";
import { fleetHoursService } from "@/services/fleetHoursService";
import type { EquipmentItem, MaintenancePart } from "@/types/scrap";
import { hourJumpNeedsConfirm, parseHourReading } from "@/utils/serviceSchedule";
import { yardDate } from "@/utils/yardDates";

export function LogServiceDialog({ equipment, open, onOpenChange, onSaved }: {
  equipment: EquipmentItem | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}) {
  const today = yardDate(new Date());
  const [hours, setHours] = useState(equipment ? String(equipment.meterReading ?? "") : "");
  const [date, setDate] = useState(today);
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [parts, setParts] = useState<MaintenancePart[]>([{ description: "", partNumber: "", qty: 1 }]);
  const [cost, setCost] = useState("");
  const [performedBy, setPerformedBy] = useState("");
  const [notes, setNotes] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const services = useMemo(() => (equipment?.serviceItems ?? []).filter((item) => item.enabled !== false), [equipment]);

  const save = async (confirmJump = false) => {
    if (!equipment) return;
    const reading = hours === "" ? null : parseHourReading(hours);
    if (hours !== "" && reading == null) {
      toast.error("Enter the hour meter.");
      return;
    }
    const last = equipment.meterReading ?? 0;
    if (reading != null && reading < last) {
      toast.error("That reading is below the last one. Leave hours blank to backfill an older service, or ask an administrator to correct the meter.");
      return;
    }
    if (reading != null && hourJumpNeedsConfirm(last, reading) && !confirmJump) {
      if (!window.confirm(`Is this right? The meter jumped from ${last} to ${reading} hours.`)) return;
      confirmJump = true;
    }
    setSaving(true);
    try {
      await fleetHoursService.logService({
        equipmentId: equipment.id,
        meterReading: reading == null ? "" : String(reading),
        completedAt: date,
        serviceItemIds: JSON.stringify(services.filter((item) => checked[item.id]).map((item) => item.id)),
        parts: JSON.stringify(parts.filter((part) => part.description || part.partNumber)),
        cost,
        performedBy,
        notes,
        confirmJump: confirmJump ? "true" : "false",
      }, photo);
      toast.success("Service saved.");
      onSaved();
      onOpenChange(false);
    } catch (error) {
      if (error instanceof ApiError && error.status === 409 && window.confirm(error.message)) {
        setSaving(false);
        await save(true);
        return;
      }
      toast.error(error instanceof Error ? error.message : "Could not save service.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Log service{equipment ? ` · ${equipment.name}` : ""}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 py-2">
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-2">
              <Label>Hour meter</Label>
              <Input inputMode="decimal" className="h-12 text-lg" value={hours} onChange={(event) => setHours(event.target.value)} />
            </div>
            <div className="grid gap-2">
              <Label>Date</Label>
              <Input type="date" value={date} onChange={(event) => setDate(event.target.value)} />
            </div>
          </div>
          <div className="space-y-2">
            <Label>Services done</Label>
            <p className="text-xs text-muted-foreground">Only checked services reset. Leave all unchecked for a repair.</p>
            {services.map((service) => (
              <label key={service.id} className="flex items-center gap-3 rounded-lg border p-3 text-sm">
                <Checkbox checked={checked[service.id] === true} onCheckedChange={(value) => setChecked((current) => ({ ...current, [service.id]: value === true }))} />
                <span>{service.name}</span>
              </label>
            ))}
          </div>
          <div className="space-y-2">
            <Label>Parts</Label>
            {parts.map((part, index) => (
              <div key={index} className="grid grid-cols-3 gap-2">
                <Input placeholder="Description" value={part.description} onChange={(event) => setParts((current) => current.map((row, rowIndex) => rowIndex === index ? { ...row, description: event.target.value } : row))} />
                <Input placeholder="Part number" value={part.partNumber} onChange={(event) => setParts((current) => current.map((row, rowIndex) => rowIndex === index ? { ...row, partNumber: event.target.value } : row))} />
                <Input type="number" min={0} placeholder="Qty" value={part.qty} onChange={(event) => setParts((current) => current.map((row, rowIndex) => rowIndex === index ? { ...row, qty: Number(event.target.value) || 0 } : row))} />
              </div>
            ))}
            <Button type="button" variant="outline" onClick={() => setParts((current) => [...current, { description: "", partNumber: "", qty: 1 }])}>Add part</Button>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-2">
              <Label>Cost</Label>
              <Input type="number" min={0} step="0.01" value={cost} onChange={(event) => setCost(event.target.value)} />
            </div>
            <div className="grid gap-2">
              <Label>Who did it</Label>
              <Input value={performedBy} onChange={(event) => setPerformedBy(event.target.value)} />
            </div>
          </div>
          <div className="grid gap-2">
            <Label>Notes</Label>
            <Textarea value={notes} onChange={(event) => setNotes(event.target.value)} rows={3} />
          </div>
          <div className="grid gap-2">
            <Label>Photo of the receipt or the work</Label>
            <Input type="file" accept="image/*" onChange={(event) => setPhoto(event.target.files?.[0] ?? null)} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button className="h-12" disabled={saving} onClick={() => save()}>Save service</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
