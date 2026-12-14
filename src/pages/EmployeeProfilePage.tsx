import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Navbar } from "@/components/layout/Navbar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/context/AuthContext";
import { learnService } from "@/services/learnService";
import { workforceService, type CertificationRecord } from "@/services/workforceService";

function certClass(window: CertificationRecord["window"]) {
  if (window === "overdue") return "bg-red-500/20 text-red-300";
  if (window === "due_soon") return "bg-amber-500/20 text-amber-200";
  return "bg-emerald-500/20 text-emerald-300";
}

export default function EmployeeProfilePage() {
  const { employeeId = "" } = useParams();
  const { user } = useAuth();
  const admin = user?.role === "admin";
  const manager = admin || user?.role === "yard_manager";
  const queryClient = useQueryClient();
  const profile = useQuery({ queryKey: ["employee", employeeId], queryFn: () => workforceService.getEmployee(employeeId) });
  const linkable = useQuery({ queryKey: ["linkable-users"], queryFn: () => workforceService.linkableUsers(), enabled: manager });
  const guides = useQuery({ queryKey: ["learn-resources"], queryFn: () => learnService.list(), enabled: manager });
  const types = useQuery({ queryKey: ["certification-types"], queryFn: () => workforceService.certificationTypes(), enabled: manager });
  const templates = useQuery({ queryKey: ["training-templates"], queryFn: () => workforceService.templates(), enabled: manager });
  const [typeId, setTypeId] = useState("forklift");
  const [issuedOn, setIssuedOn] = useState("");
  const [expiresOn, setExpiresOn] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [resourceId, setResourceId] = useState("");
  const employee = profile.data?.employee;
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["employee", employeeId] });

  const saveProfile = useMutation({
    mutationFn: (body: Record<string, unknown>) => workforceService.updateEmployee(employeeId, body),
    onSuccess: async () => { await refresh(); toast.success("Employee saved"); },
    onError: (error: Error) => toast.error(error.message),
  });
  const addCert = useMutation({
    mutationFn: () => workforceService.addCertification({ employeeId, typeId, issuedOn, expiresOn }, file),
    onSuccess: async () => { setFile(null); setIssuedOn(""); setExpiresOn(""); await refresh(); toast.success("Certification saved"); },
    onError: (error: Error) => toast.error(error.message),
  });
  const removeCert = useMutation({
    mutationFn: (id: string) => workforceService.deleteCertification(id),
    onSuccess: async () => { await refresh(); toast.success("Certification removed"); },
    onError: (error: Error) => toast.error(error.message),
  });
  const assign = useMutation({
    mutationFn: () => workforceService.assignTraining(employeeId, resourceId),
    onSuccess: async () => { await refresh(); toast.success("Guide assigned"); },
    onError: (error: Error) => toast.error(error.message),
  });
  const signOff = useMutation({
    mutationFn: (id: string) => workforceService.signOffTraining(id),
    onSuccess: async () => { await refresh(); toast.success("Signed off"); },
    onError: (error: Error) => toast.error(error.message),
  });
  const apply = useMutation({
    mutationFn: (id: string) => workforceService.applyTemplate(id, employeeId),
    onSuccess: async (result) => { await refresh(); toast.success(`${result.created} guide${result.created === 1 ? "" : "s"} assigned`); },
    onError: (error: Error) => toast.error(error.message),
  });
  const addContact = useMutation({
    mutationFn: (body: { name: string; relationship: string; phone: string }) => workforceService.addContact({ employeeId, ...body }),
    onSuccess: async () => { await refresh(); toast.success("Contact saved"); },
    onError: (error: Error) => toast.error(error.message),
  });
  const addDocument = useMutation({
    mutationFn: ({ kind, doc }: { kind: string; doc: File }) => workforceService.addDocument({ employeeId, kind }, doc),
    onSuccess: async () => { await refresh(); toast.success("Document saved"); },
    onError: (error: Error) => toast.error(error.message),
  });

  const mine = employee?.userId && employee.userId === user?.id;
  const certs = profile.data?.certifications ?? [];
  const attention = certs.filter((cert) => cert.window !== "current");

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <Navbar />
      <main className="mx-auto max-w-5xl space-y-5 p-4 sm:p-6">
        <Link to="/team?tab=employees" className="text-sm text-emerald-300">Back to employees</Link>
        {profile.isPending && <p>Loading employee…</p>}
        {profile.isError && <p className="text-amber-200">{(profile.error as Error).message}</p>}
        {employee && (
          <>
            <header>
              <p className="font-mono text-xs tracking-widest text-emerald-400">EMPLOYEE</p>
              <h1 className="text-3xl font-black">{employee.displayName}</h1>
              <p className="text-slate-400">{employee.jobTitle || "No title"}{employee.status === "inactive" ? " · Inactive" : ""}</p>
            </header>

            {manager && (
              <Card className="rounded-2xl border-slate-800 bg-slate-900">
                <CardHeader><CardTitle>Profile and login</CardTitle></CardHeader>
                <CardContent>
                  <form key={linkable.isSuccess ? "linked" : "waiting"} className="grid gap-3 sm:grid-cols-2" onSubmit={(event) => {
                    event.preventDefault();
                    const form = new FormData(event.currentTarget);
                    saveProfile.mutate({
                      displayName: String(form.get("displayName") || ""),
                      jobTitle: String(form.get("jobTitle") || ""),
                      phone: String(form.get("phone") || ""),
                      hiredOn: String(form.get("hiredOn") || ""),
                      notes: String(form.get("notes") || ""),
                      status: String(form.get("status") || "active"),
                      userId: String(form.get("userId") || ""),
                    });
                  }}>
                    <Input name="displayName" defaultValue={employee.displayName} className="border-slate-700 bg-slate-950" />
                    <Input name="jobTitle" defaultValue={employee.jobTitle} placeholder="Job title" className="border-slate-700 bg-slate-950" />
                    <Input name="phone" defaultValue={employee.phone} placeholder="Phone" className="border-slate-700 bg-slate-950" />
                    <Input name="hiredOn" type="date" defaultValue={employee.hiredOn ?? ""} className="border-slate-700 bg-slate-950" />
                    <select name="status" defaultValue={employee.status} className="h-10 rounded-md border border-slate-700 bg-slate-950 px-3">
                      <option value="active">Active</option>
                      <option value="inactive">Inactive</option>
                    </select>
                    <select name="userId" defaultValue={employee.userId ?? ""} className="h-10 rounded-md border border-slate-700 bg-slate-950 px-3">
                      <option value="">No login linked</option>
                      {(linkable.data?.users ?? []).map((account) => (
                        <option key={account.id} value={account.id}>{account.fullName} ({account.username}) · {account.role}</option>
                      ))}
                      {employee.userId && !(linkable.data?.users ?? []).some((account) => account.id === employee.userId) && (
                        <option value={employee.userId}>{employee.linkedName || employee.linkedUsername} · current link</option>
                      )}
                    </select>
                    <Input name="notes" defaultValue={employee.notes} placeholder="Notes" className="border-slate-700 bg-slate-950 sm:col-span-2" />
                    <Button type="submit" disabled={saveProfile.isPending} className="bg-emerald-600 sm:col-span-2">Save profile</Button>
                  </form>
                  {user?.role === "yard_manager" && <p className="mt-3 text-xs text-slate-400">Managers can link yard employee and scale operator logins. Administrators can link any login, and each login can belong to only one employee.</p>}
                </CardContent>
              </Card>
            )}

            <Card className="rounded-2xl border-slate-800 bg-slate-900">
              <CardHeader><CardTitle>Expiring</CardTitle></CardHeader>
              <CardContent className="space-y-2">
                {attention.length === 0 && <p className="text-sm text-slate-400">No cards are due in the next 30 days.</p>}
                {attention.map((cert) => (
                  <div key={cert.id} className="flex items-center justify-between rounded-xl bg-slate-950 p-3">
                    <span>{cert.typeName}</span>
                    <Badge className={certClass(cert.window)}>{cert.window === "overdue" ? "Overdue" : "Due soon"} {cert.expiresOn}</Badge>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card className="rounded-2xl border-slate-800 bg-slate-900">
              <CardHeader><CardTitle>Certifications and sign-offs</CardTitle></CardHeader>
              <CardContent className="space-y-3">
                {certs.map((cert) => (
                  <div key={cert.id} className="flex flex-col gap-2 rounded-xl bg-slate-950 p-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <p className="font-bold">{cert.typeName}</p>
                      <p className="text-xs text-slate-400">Issued {cert.issuedOn}{cert.expiresOn ? ` · expires ${cert.expiresOn}` : " · does not expire"}</p>
                    </div>
                    <div className="flex gap-2">
                      <Badge className={certClass(cert.window)}>{cert.window === "overdue" ? "Overdue" : cert.window === "due_soon" ? "Due soon" : "Current"}</Badge>
                      {cert.hasFile && <a className="text-sm text-emerald-300" href={`/api/workforce/certifications/${cert.id}/file`} target="_blank" rel="noreferrer">Card</a>}
                      {manager && <Button variant="outline" className="border-slate-700" onClick={() => removeCert.mutate(cert.id)}>Remove</Button>}
                    </div>
                  </div>
                ))}
                {manager && (
                  <form className="grid gap-2 sm:grid-cols-2" onSubmit={(event) => { event.preventDefault(); addCert.mutate(); }}>
                    <select className="h-10 rounded-md border border-slate-700 bg-slate-950 px-3" value={typeId} onChange={(event) => setTypeId(event.target.value)}>
                      {(types.data?.types ?? []).map((type) => <option key={type.id} value={type.id}>{type.name}</option>)}
                    </select>
                    <Input type="date" value={issuedOn} onChange={(event) => setIssuedOn(event.target.value)} className="border-slate-700 bg-slate-950" aria-label="Issued on" />
                    <Input type="date" value={expiresOn} onChange={(event) => setExpiresOn(event.target.value)} className="border-slate-700 bg-slate-950" aria-label="Expires on" />
                    <Input type="file" accept="image/*,application/pdf" onChange={(event) => setFile(event.target.files?.[0] ?? null)} className="border-slate-700 bg-slate-950" />
                    <Button type="submit" disabled={addCert.isPending || !issuedOn} className="bg-emerald-600 sm:col-span-2">Add certification</Button>
                    <p className="text-xs text-slate-400 sm:col-span-2">Leave expiry blank to use the default. Machine sign-offs do not expire. Upload the card photo or PDF.</p>
                  </form>
                )}
              </CardContent>
            </Card>

            <Card className="rounded-2xl border-slate-800 bg-slate-900">
              <CardHeader><CardTitle>Training</CardTitle></CardHeader>
              <CardContent className="space-y-3">
                {(profile.data?.training ?? []).map((item) => (
                  <div key={item.id} className="flex flex-col gap-2 rounded-xl bg-slate-950 p-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <p className="font-bold">{item.resourceTitle}</p>
                      <p className="text-xs text-slate-400">{item.signedOffAt ? "Signed off" : item.completedAt ? "Completed" : "Assigned"}</p>
                    </div>
                    <div className="flex gap-2">
                      {mine && !item.completedAt && <Button className="bg-emerald-600" onClick={() => workforceService.completeTraining(item.id).then(refresh).catch((error: Error) => toast.error(error.message))}>Mark complete</Button>}
                      {manager && !item.signedOffAt && <Button variant="outline" className="border-slate-700" disabled={signOff.isPending} onClick={() => signOff.mutate(item.id)}>Sign off</Button>}
                    </div>
                  </div>
                ))}
                {manager && (
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <select className="h-10 flex-1 rounded-md border border-slate-700 bg-slate-950 px-3" value={resourceId} onChange={(event) => setResourceId(event.target.value)}>
                      <option value="">Assign a Learn guide</option>
                      {(guides.data?.resources ?? []).map((guide) => <option key={guide.id} value={guide.id}>{guide.title}</option>)}
                    </select>
                    <Button disabled={!resourceId || assign.isPending} onClick={() => assign.mutate()} className="bg-emerald-600">Assign</Button>
                    {(templates.data?.templates ?? []).filter((item) => item.kind === "new_hire").map((item) => (
                      <Button key={item.id} variant="outline" className="border-slate-700" disabled={apply.isPending} onClick={() => apply.mutate(item.id)}>Assign new-hire checklist</Button>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

            {profile.data?.incidents && profile.data.incidents.length > 0 && (
              <Card className="rounded-2xl border-slate-800 bg-slate-900">
                <CardHeader><CardTitle>Incidents</CardTitle></CardHeader>
                <CardContent className="space-y-2">
                  {profile.data.incidents.map((incident) => (
                    <div key={incident.id} className="rounded-xl bg-slate-950 p-3">
                      <p className="font-bold">{incident.kind === "near_miss" ? "Near miss" : "Incident"} · {incident.occurredOn}</p>
                      <p className="text-sm text-slate-300">{incident.description}</p>
                      {incident.equipmentName && <p className="text-xs text-slate-400">{incident.equipmentName}</p>}
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}

            {admin && profile.data?.contacts && (
              <Card className="rounded-2xl border-slate-800 bg-slate-900">
                <CardHeader><CardTitle>Emergency contacts</CardTitle></CardHeader>
                <CardContent className="space-y-3">
                  <p className="text-xs text-slate-400">Visible to administrators only.</p>
                  {profile.data.contacts.map((contact) => (
                    <div key={contact.id} className="flex items-center justify-between rounded-xl bg-slate-950 p-3">
                      <span>{contact.name} · {contact.relationship} · {contact.phone}</span>
                      <Button variant="outline" className="border-slate-700" onClick={() => workforceService.deleteContact(contact.id).then(refresh).catch((error: Error) => toast.error(error.message))}>Remove</Button>
                    </div>
                  ))}
                  <form className="grid gap-2 sm:grid-cols-3" onSubmit={(event) => {
                    event.preventDefault();
                    const form = new FormData(event.currentTarget);
                    addContact.mutate({ name: String(form.get("name") || ""), relationship: String(form.get("relationship") || ""), phone: String(form.get("phone") || "") });
                    event.currentTarget.reset();
                  }}>
                    <Input name="name" placeholder="Name" required className="border-slate-700 bg-slate-950" />
                    <Input name="relationship" placeholder="Relationship" className="border-slate-700 bg-slate-950" />
                    <Input name="phone" placeholder="Phone" required className="border-slate-700 bg-slate-950" />
                    <Button type="submit" className="bg-emerald-600 sm:col-span-3">Add contact</Button>
                  </form>
                </CardContent>
              </Card>
            )}

            {admin && profile.data?.documents && (
              <Card className="rounded-2xl border-slate-800 bg-slate-900">
                <CardHeader><CardTitle>W-4 and I-9</CardTitle></CardHeader>
                <CardContent className="space-y-3">
                  <p className="text-xs text-slate-400">Visible to administrators only.</p>
                  {profile.data.documents.map((doc) => (
                    <a key={doc.id} className="block rounded-xl bg-slate-950 p-3 text-emerald-300" href={`/api/workforce/documents/${doc.id}/file`} target="_blank" rel="noreferrer">{doc.kind.toUpperCase()} · {doc.fileName}</a>
                  ))}
                  <form className="flex flex-col gap-2 sm:flex-row" onSubmit={(event) => {
                    event.preventDefault();
                    const form = new FormData(event.currentTarget);
                    const doc = form.get("file");
                    if (!(doc instanceof File) || !doc.size) return;
                    addDocument.mutate({ kind: String(form.get("kind") || "w4"), doc });
                    event.currentTarget.reset();
                  }}>
                    <select name="kind" className="h-10 rounded-md border border-slate-700 bg-slate-950 px-3">
                      <option value="w4">W-4</option>
                      <option value="i9">I-9</option>
                    </select>
                    <Input name="file" type="file" accept="image/*,application/pdf" required className="border-slate-700 bg-slate-950" />
                    <Button type="submit" className="bg-emerald-600">Upload</Button>
                  </form>
                </CardContent>
              </Card>
            )}
          </>
        )}
      </main>
    </div>
  );
}
