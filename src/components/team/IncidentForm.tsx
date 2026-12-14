import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/context/AuthContext";
import { storageService } from "@/services/storageService";
import { workforceService } from "@/services/workforceService";
import { yardDate } from "@/utils/yardDates";

export function IncidentForm({ equipmentId, onSaved }: { equipmentId?: string; onSaved?: () => void }) {
  const { user } = useAuth();
  const manager = user?.role === "admin" || user?.role === "yard_manager";
  const queryClient = useQueryClient();
  const employees = useQuery({ queryKey: ["employees"], queryFn: () => workforceService.listEmployees(), enabled: manager });
  const me = useQuery({ queryKey: ["workforce-me"], queryFn: () => workforceService.me(), enabled: !manager });
  const [kind, setKind] = useState<"incident" | "near_miss">("near_miss");
  const [occurredOn, setOccurredOn] = useState(yardDate(new Date()));
  const [employeeId, setEmployeeId] = useState("");
  const [machineId, setMachineId] = useState(equipmentId || "");
  const [description, setDescription] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const machines = storageService.getEquipment();
  const save = useMutation({
    mutationFn: () => workforceService.createIncident({
      kind,
      occurredOn,
      employeeId: manager ? employeeId : me.data?.employee?.id || "",
      equipmentId: machineId,
      description,
    }, files),
    onSuccess: async () => {
      toast.success("Report saved");
      setDescription("");
      setFiles([]);
      await queryClient.invalidateQueries({ queryKey: ["incidents"] });
      onSaved?.();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  return (
    <form className="space-y-3" onSubmit={(event) => { event.preventDefault(); save.mutate(); }}>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-sm">
          <Label>Kind</Label>
          <select className="h-10 rounded-md border border-slate-700 bg-slate-950 px-3" value={kind} onChange={(event) => setKind(event.target.value as "incident" | "near_miss")}>
            <option value="near_miss">Near miss</option>
            <option value="incident">Incident</option>
          </select>
        </label>
        <label className="grid gap-1 text-sm">
          <Label>Date</Label>
          <Input type="date" value={occurredOn} onChange={(event) => setOccurredOn(event.target.value)} className="border-slate-700 bg-slate-950" />
        </label>
        {manager && (
          <label className="grid gap-1 text-sm">
            <Label>Employee</Label>
            <select className="h-10 rounded-md border border-slate-700 bg-slate-950 px-3" value={employeeId} onChange={(event) => setEmployeeId(event.target.value)}>
              <option value="">Choose</option>
              {(employees.data?.employees ?? []).map((employee) => <option key={employee.id} value={employee.id}>{employee.displayName}</option>)}
            </select>
          </label>
        )}
        <label className="grid gap-1 text-sm">
          <Label>Machine</Label>
          <select className="h-10 rounded-md border border-slate-700 bg-slate-950 px-3" value={machineId} onChange={(event) => setMachineId(event.target.value)}>
            <option value="">None</option>
            {machines.map((machine) => <option key={machine.id} value={machine.id}>{machine.name}</option>)}
          </select>
        </label>
      </div>
      {!manager && me.data && !me.data.employee && <p className="text-sm text-amber-200">Ask a manager to link your login to your employee profile before filing a report.</p>}
      <Textarea value={description} onChange={(event) => setDescription(event.target.value)} placeholder="What happened?" className="border-slate-700 bg-slate-950" />
      <Input type="file" accept="image/*,application/pdf" multiple onChange={(event) => setFiles(Array.from(event.target.files ?? []).slice(0, 4))} className="border-slate-700 bg-slate-950" />
      <Button type="submit" disabled={save.isPending} className="bg-emerald-600 hover:bg-emerald-500">Save report</Button>
    </form>
  );
}
