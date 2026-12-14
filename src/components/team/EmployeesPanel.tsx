import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { learnService } from "@/services/learnService";
import { workforceService, type CertificationRecord } from "@/services/workforceService";

function certClass(window: CertificationRecord["window"]) {
  if (window === "overdue") return "bg-red-500/20 text-red-300";
  if (window === "due_soon") return "bg-amber-500/20 text-amber-200";
  return "bg-emerald-500/20 text-emerald-300";
}

export function EmployeesPanel() {
  const queryClient = useQueryClient();
  const employees = useQuery({ queryKey: ["employees"], queryFn: () => workforceService.listEmployees() });
  const expiring = useQuery({ queryKey: ["workforce-expiring"], queryFn: () => workforceService.expiring() });
  const templates = useQuery({ queryKey: ["training-templates"], queryFn: () => workforceService.templates() });
  const guides = useQuery({ queryKey: ["learn-resources"], queryFn: () => learnService.list() });
  const types = useQuery({ queryKey: ["certification-types"], queryFn: () => workforceService.certificationTypes() });
  const [name, setName] = useState("");
  const [jobTitle, setJobTitle] = useState("");
  const [selectedGuides, setSelectedGuides] = useState<string[] | null>(null);
  const template = templates.data?.templates.find((item) => item.kind === "new_hire") ?? templates.data?.templates[0];
  const guideIds = selectedGuides ?? template?.items.map((item) => item.resourceId).filter((id): id is string => Boolean(id)) ?? [];

  const create = useMutation({
    mutationFn: () => workforceService.createEmployee({ displayName: name, jobTitle }),
    onSuccess: async () => {
      setName("");
      setJobTitle("");
      await queryClient.invalidateQueries({ queryKey: ["employees"] });
      toast.success("Employee added");
    },
    onError: (error: Error) => toast.error(error.message),
  });
  const saveTemplate = useMutation({
    mutationFn: () => template ? workforceService.saveTemplate(template.id, { name: template.name, items: guideIds.map((resourceId) => ({ resourceId })) }) : Promise.resolve(null),
    onSuccess: async () => {
      setSelectedGuides(null);
      await queryClient.invalidateQueries({ queryKey: ["training-templates"] });
      toast.success("New-hire checklist saved");
    },
    onError: (error: Error) => toast.error(error.message),
  });
  const saveMonths = useMutation({
    mutationFn: ({ id, months }: { id: string; months: number }) => workforceService.updateCertificationType(id, months),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["certification-types"] });
      toast.success("Default validity saved");
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const boxes = [...(expiring.data?.overdue ?? []), ...(expiring.data?.dueSoon ?? [])];

  return (
    <div className="mt-5 space-y-5">
      <Card className="rounded-2xl border-slate-800 bg-slate-900">
        <CardHeader><CardTitle>Expiring</CardTitle></CardHeader>
        <CardContent className="space-y-2">
          {expiring.isPending && <p className="text-sm text-slate-400">Checking cards…</p>}
          {expiring.data && boxes.length === 0 && <p className="text-sm text-slate-400">No cards are due in the next 30 days.</p>}
          {boxes.map((cert) => (
            <div key={cert.id} className="flex items-center justify-between gap-3 rounded-xl bg-slate-950 p-3">
              <span>{cert.employeeName} · {cert.typeName}</span>
              <Badge className={certClass(cert.window)}>{cert.window === "overdue" ? `Overdue ${cert.expiresOn}` : `Due ${cert.expiresOn}`}</Badge>
            </div>
          ))}
        </CardContent>
      </Card>

      <div className="flex flex-col gap-2 sm:flex-row">
        <Input value={name} onChange={(event) => setName(event.target.value)} placeholder="Employee name" className="border-slate-700 bg-slate-900" />
        <Input value={jobTitle} onChange={(event) => setJobTitle(event.target.value)} placeholder="Job title" className="border-slate-700 bg-slate-900" />
        <Button disabled={!name.trim() || create.isPending} onClick={() => create.mutate()} className="bg-emerald-600">Add employee</Button>
      </div>
      {employees.isError && <p className="text-sm text-amber-200">{(employees.error as Error).message}</p>}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {(employees.data?.employees ?? []).map((employee) => (
          <Link key={employee.id} to={`/team/employees/${employee.id}`} className="rounded-2xl border border-slate-800 bg-slate-900 p-4 hover:border-emerald-600">
            <p className="font-bold">{employee.displayName}</p>
            <p className="text-sm text-slate-400">{employee.jobTitle || "No title"} · {employee.linkedUsername ? `Login ${employee.linkedUsername}` : "No login linked"}</p>
            <div className="mt-3 flex gap-2">
              {!!employee.certSummary?.overdue && <Badge className="bg-red-500/20 text-red-300">{employee.certSummary.overdue} overdue</Badge>}
              {!!employee.certSummary?.dueSoon && <Badge className="bg-amber-500/20 text-amber-200">{employee.certSummary.dueSoon} due soon</Badge>}
              {!employee.certSummary?.overdue && !employee.certSummary?.dueSoon && <Badge className="bg-emerald-500/20 text-emerald-300">Cards current</Badge>}
            </div>
          </Link>
        ))}
      </div>

      <Card className="rounded-2xl border-slate-800 bg-slate-900">
        <CardHeader><CardTitle>New-hire checklist</CardTitle></CardHeader>
        <CardContent className="space-y-2">
          <p className="text-sm text-slate-400">Pick Learn guides once. Assigning the checklist to someone copies each title onto their training.</p>
          {(guides.data?.resources ?? []).map((guide) => (
            <label key={guide.id} className="flex items-center gap-3 rounded-xl bg-slate-950 p-3 text-sm">
              <input type="checkbox" checked={guideIds.includes(guide.id)} onChange={(event) => {
                const next = new Set(guideIds);
                if (event.target.checked) next.add(guide.id); else next.delete(guide.id);
                setSelectedGuides([...next]);
              }} />
              {guide.title}
            </label>
          ))}
          {guides.data && guides.data.resources.length === 0 && <p className="text-sm text-slate-400">Add a guide on the Learn page first.</p>}
          {template && <Button disabled={saveTemplate.isPending} onClick={() => saveTemplate.mutate()} className="bg-emerald-600">Save checklist</Button>}
        </CardContent>
      </Card>

      <Card className="rounded-2xl border-slate-800 bg-slate-900">
        <CardHeader><CardTitle>Certification defaults</CardTitle></CardHeader>
        <CardContent className="space-y-2">
          {(types.data?.types ?? []).map((type) => (
            <div key={type.id} className="flex items-center justify-between gap-3 rounded-xl bg-slate-950 p-3">
              <span>{type.name}</span>
              {type.kind === "machine_signoff" ? <span className="text-sm text-slate-400">Does not expire</span> : (
                <form className="flex items-center gap-2" onSubmit={(event) => {
                  event.preventDefault();
                  const months = Number(new FormData(event.currentTarget).get("months"));
                  saveMonths.mutate({ id: type.id, months });
                }}>
                  <Input name="months" type="number" min={1} max={120} defaultValue={type.defaultValidMonths ?? 12} className="w-24 border-slate-700 bg-slate-900" />
                  <span className="text-xs text-slate-400">months</span>
                  <Button type="submit" variant="outline" className="border-slate-700">Save</Button>
                </form>
              )}
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
