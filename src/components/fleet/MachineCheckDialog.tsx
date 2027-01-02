import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { workforceService } from "@/services/workforceService";
import type { EquipmentItem } from "@/types/scrap";
import { CERTIFICATION_TYPE_SEEDS } from "@/utils/certStatus";
import { machineChecklist } from "@/utils/serviceSchedule";

export function MachineCheckDialog({ equipment, open, onOpenChange, onSaved }: {
  equipment: EquipmentItem | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}) {
  const me = useQuery({ queryKey: ["workforce-me"], queryFn: () => workforceService.me(), enabled: open });
  const labels = equipment ? machineChecklist(equipment) : [];
  const [passed, setPassed] = useState<Record<string, boolean>>({});
  const [hours, setHours] = useState("");
  const [greased, setGreased] = useState(false);
  const signoffName = CERTIFICATION_TYPE_SEEDS.find((type) => type.id === equipment?.signoffTypeId)?.name;
  const allowed = Boolean(equipment?.signoffTypeId && me.data?.signoffTypeIds.includes(equipment.signoffTypeId));
  const save = useMutation({
    mutationFn: (confirmJump: boolean) => workforceService.logMachineCheck({
      equipmentId: equipment?.id || "",
      hourReading: Number(hours),
      greased,
      confirmJump,
      items: labels.map((label) => ({ label, passed: passed[label] === true })),
    }),
    onSuccess: (result) => {
      toast.success(result.failed ? "Check saved. The machine is flagged." : "Pre-use check saved.");
      onSaved();
      onOpenChange(false);
    },
    onError: (error: Error) => {
      if (error.message.startsWith("Is this right?") && window.confirm(error.message)) {
        save.mutate(true);
        return;
      }
      toast.error(error.message);
    },
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Daily check{equipment ? ` · ${equipment.name}` : ""}</DialogTitle>
        </DialogHeader>
        {!equipment?.signoffTypeId && <p className="text-sm text-amber-700">Set a machine sign-off on this machine before an operator can log a check.</p>}
        {equipment?.signoffTypeId && me.data && !allowed && (
          <p className="text-sm text-amber-700">Only an operator with a current {signoffName || "machine"} sign-off can log this check. Ask a manager to link your login and record the sign-off.</p>
        )}
        {allowed && (
          <div className="space-y-3">
            <div className="grid gap-2">
              <Label>Hour meter</Label>
              <Input inputMode="decimal" min={0} value={hours} placeholder={String(equipment?.meterReading ?? 0)} onChange={(event) => setHours(event.target.value)} />
            </div>
            {labels.map((label) => (
              <label key={label} className="flex items-center gap-3 rounded-lg border p-3 text-sm">
                <Checkbox checked={passed[label] === true} onCheckedChange={(checked) => setPassed((current) => ({ ...current, [label]: checked === true }))} />
                <span>{label}</span>
              </label>
            ))}
            <label className="flex items-center gap-3 rounded-lg border p-3 text-sm">
              <Checkbox checked={greased} onCheckedChange={(checked) => setGreased(checked === true)} />
              <span>Greased (optional)</span>
            </label>
            <p className="text-xs text-muted-foreground">Leave an item unchecked if it failed. A failed item flags the machine on Fleet.</p>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Close</Button>
          {allowed && <Button disabled={save.isPending || hours === ""} onClick={() => save.mutate(false)}>Save check</Button>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
