import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/context/AuthContext";
import { ApiError } from "@/services/apiClient";
import { fleetHoursService } from "@/services/fleetHoursService";
import type { EquipmentItem } from "@/types/scrap";
import { hourJumpNeedsConfirm, parseHourReading } from "@/utils/serviceSchedule";

export function LogHoursDialog({ equipment, open, onOpenChange, onSaved }: {
  equipment: EquipmentItem | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}) {
  const { isAdmin } = useAuth();
  const [hours, setHours] = useState("");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const last = equipment?.meterReading ?? 0;

  const save = async (confirmJump = false, correction = false, replacement = false) => {
    if (!equipment) return;
    const reading = parseHourReading(hours);
    if (reading == null) {
      toast.error("Enter the hour meter.");
      return;
    }
    if (!correction && reading < last) {
      toast.error("That reading is below the last one. An administrator can correct it.");
      return;
    }
    if (!correction && hourJumpNeedsConfirm(last, reading) && !confirmJump) {
      if (!window.confirm(`Is this right? The meter jumped from ${last} to ${reading} hours.`)) return;
      confirmJump = true;
    }
    if (correction && !reason.trim()) {
      toast.error("Enter a reason for the correction.");
      return;
    }
    setSaving(true);
    try {
      if (correction) await fleetHoursService.correctHours({ equipmentId: equipment.id, reading, reason: reason.trim(), meterReplacement: replacement });
      else await fleetHoursService.logHours({ equipmentId: equipment.id, reading, confirmJump });
      toast.success(correction ? "Hour meter corrected." : "Hours saved.");
      setHours("");
      setReason("");
      onSaved();
      onOpenChange(false);
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        if (window.confirm(error.message)) {
          setSaving(false);
          await save(true, correction, replacement);
          return;
        }
      } else {
        toast.error(error instanceof Error ? error.message : "Could not save hours.");
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Log hours{equipment ? ` · ${equipment.name}` : ""}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 py-2">
          <p className="text-sm text-muted-foreground">Last reading: {last} {equipment?.meterLabel || "hours"}</p>
          <div className="grid gap-2">
            <Label htmlFor="hour-meter">Hour meter</Label>
            <Input id="hour-meter" inputMode="decimal" className="h-14 text-2xl" value={hours} onChange={(event) => setHours(event.target.value)} placeholder={String(last)} />
          </div>
          {isAdmin && (
            <div className="grid gap-2">
              <Label htmlFor="hour-reason">Admin correction reason</Label>
              <Input id="hour-reason" value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Typo, replaced meter, or other reason" />
            </div>
          )}
        </div>
        <DialogFooter className="flex-col gap-2 sm:flex-col">
          <Button className="h-12 w-full text-base" disabled={saving || !hours} onClick={() => save()}>Save hours</Button>
          {isAdmin && (
            <div className="grid w-full grid-cols-2 gap-2">
              <Button variant="outline" disabled={saving || !hours} onClick={() => save(true, true, false)}>Correct reading</Button>
              <Button variant="outline" disabled={saving || !hours} onClick={() => save(true, true, true)}>Meter replaced</Button>
            </div>
          )}
          <Button variant="ghost" className="w-full" onClick={() => onOpenChange(false)}>Cancel</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
