import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { CheckCircle2, Clock, Play, Plus, Square, Wrench } from "lucide-react";
import { Navbar } from "@/components/layout/Navbar";
import { IncidentForm } from "@/components/team/IncidentForm";
import { EmployeesPanel } from "@/components/team/EmployeesPanel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/context/AuthContext";
import { useQuery } from "@tanstack/react-query";
import { storageService } from "@/services/storageService";
import { workforceService } from "@/services/workforceService";
import type { ChecklistRun, TaskPriority, TaskStatus, YardTask } from "@/types/scrap";
import { openPunches, punchStartedOnEarlierDay, punchesOnYardDay, yardToday } from "@/utils/teamRoster";
import { yardDate } from "@/utils/yardDates";

const template = ["Zero and verify scale", "Count opening / closing cash", "Check camera feeds", "Complete gate and yard walk"];
const mins = (ms: number) => Math.max(0, Math.floor(ms / 60000));
const duration = (entry: { clockInAt: string; clockOutAt?: string; breakMinutes: number }) => {
  const elapsed = (entry.clockOutAt ? new Date(entry.clockOutAt) : new Date()).getTime() - new Date(entry.clockInAt).getTime() - entry.breakMinutes * 60000;
  return `${Math.floor(mins(elapsed) / 60)}h ${mins(elapsed) % 60}m`;
};

export default function TeamOpsPage() {
  const [params] = useSearchParams();
  const tab = params.get("tab") || "clock";
  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <Navbar />
      <main className="mx-auto max-w-7xl p-4 sm:p-6">
        <p className="font-mono text-xs tracking-widest text-emerald-400">PEOPLE & READINESS</p>
        <h1 className="mb-1 text-3xl font-black">Team Ops</h1>
        <p className="mb-6 text-slate-400">Crew, certifications, training, and the opening routine. Trucks and tools stay on Fleet & Tools.</p>
        <Tabs defaultValue={tab}>
          <TabsList className="h-auto flex-wrap gap-1 bg-slate-900">
            <TabsTrigger value="clock">Time clock</TabsTrigger>
            <TabsTrigger value="checklists">Checklists</TabsTrigger>
            <TabsTrigger value="tasks">Task board</TabsTrigger>
            <TabsTrigger value="employees">Employees</TabsTrigger>
            <TabsTrigger value="incidents">Incidents</TabsTrigger>
            <TabsTrigger value="equipment">Equipment</TabsTrigger>
          </TabsList>
          <TabsContent value="clock"><TimeClock /></TabsContent>
          <TabsContent value="checklists"><Checklists /></TabsContent>
          <TabsContent value="tasks"><TaskBoard /></TabsContent>
          <TabsContent value="employees"><EmployeesPanel /></TabsContent>
          <TabsContent value="incidents"><Incidents /></TabsContent>
          <TabsContent value="equipment"><Equipment /></TabsContent>
        </Tabs>
      </main>
    </div>
  );
}

function TimeClock() {
  const { user } = useAuth();
  const [entries, setEntries] = useState(storageService.getTimeClockEntries());
  const [confirmEarlier, setConfirmEarlier] = useState(false);
  const today = yardToday();
  const todays = punchesOnYardDay(entries, today);
  const stillOpen = openPunches(entries).filter((entry) => !todays.some((row) => row.id === entry.id));
  const roster = [...todays, ...stillOpen];
  const mine = openPunches(entries).find((entry) => entry.userId === user?.id);
  const save = (entry: Parameters<typeof storageService.saveTimeClockEntry>[0]) => {
    storageService.saveTimeClockEntry(entry);
    setEntries(storageService.getTimeClockEntries());
    setConfirmEarlier(false);
  };
  const punchOut = () => {
    if (!mine) return;
    if (punchStartedOnEarlierDay(mine, today) && !confirmEarlier) {
      setConfirmEarlier(true);
      return;
    }
    save({ ...mine, clockOutAt: new Date().toISOString() });
  };
  if (!user) return null;
  return (
    <div className="mt-5 grid gap-5 lg:grid-cols-3">
      <Card className="rounded-2xl border-slate-800 bg-slate-900 lg:col-span-1">
        <CardHeader><CardTitle>My shift</CardTitle></CardHeader>
        <CardContent className="space-y-4 text-center">
          <Clock className="mx-auto h-12 w-12 text-emerald-400" />
          <p className="text-slate-400">{mine ? `On the clock since ${yardDate(mine.clockInAt)} · ${duration(mine)}` : "You are currently off the clock."}</p>
          {confirmEarlier && mine && (
            <div className="rounded-xl border border-amber-600 bg-amber-950/40 p-3 text-left text-sm text-amber-100" data-testid="earlier-punch-confirm">
              <p>This punch started on {yardDate(mine.clockInAt)}, not today. Punching out now closes that earlier shift.</p>
              <div className="mt-3 flex gap-2">
                <Button variant="outline" className="border-slate-600" onClick={() => setConfirmEarlier(false)}>Keep it open</Button>
                <Button className="bg-red-600 hover:bg-red-500" onClick={punchOut}>Close that shift</Button>
              </div>
            </div>
          )}
          {!confirmEarlier && <Button className={mine ? "bg-red-600 hover:bg-red-500" : "bg-emerald-600 hover:bg-emerald-500"} onClick={() => mine
            ? punchOut()
            : save({ id: `time-${Date.now()}`, userId: user.id, userName: user.fullName, clockInAt: new Date().toISOString(), breakMinutes: 0 })}>
            {mine ? <><Square className="mr-2 h-4 w-4" />Punch out</> : <><Play className="mr-2 h-4 w-4" />Punch in</>}
          </Button>}
        </CardContent>
      </Card>
      <Card className="rounded-2xl border-slate-800 bg-slate-900 lg:col-span-2">
        <CardHeader><CardTitle>Today’s roster</CardTitle></CardHeader>
        <CardContent className="space-y-2">
          {roster.map((entry) => (
            <div className="flex justify-between gap-3 rounded-xl bg-slate-950 p-3" key={entry.id}>
              <span>{entry.userName}</span>
              <span className={entry.clockOutAt ? "text-slate-400" : "text-emerald-400"}>
                {entry.clockOutAt ? duration(entry) : punchStartedOnEarlierDay(entry, today) ? `Still open from ${yardDate(entry.clockInAt)}` : "CLOCKED IN"}
              </span>
            </div>
          ))}
          {roster.length === 0 && <p className="text-slate-500">No punches today.</p>}
        </CardContent>
      </Card>
    </div>
  );
}

function Checklists() {
  const today = yardToday();
  const [runs, setRuns] = useState(storageService.getChecklistRuns());
  const get = (shift: "OPENING" | "CLOSING") => runs.find((run) => run.date === today && run.shift === shift) || {
    id: `check-${today}-${shift}`, date: today, shift, items: template.map((label, index) => ({ id: `${shift}-${index}`, label, completed: false })),
  };
  const flip = (run: ChecklistRun, itemId: string) => {
    const next = { ...run, items: run.items.map((item) => item.id === itemId ? { ...item, completed: !item.completed, completedAt: !item.completed ? new Date().toISOString() : undefined } : item) };
    storageService.saveChecklistRun(next);
    setRuns(storageService.getChecklistRuns());
  };
  return (
    <div className="mt-5 grid gap-5 md:grid-cols-2">
      {(["OPENING", "CLOSING"] as const).map((shift) => {
        const run = get(shift);
        const done = run.items.filter((item) => item.completed).length;
        return (
          <Card key={shift} className="rounded-2xl border-slate-800 bg-slate-900">
            <CardHeader><CardTitle className="flex justify-between">{shift} checklist <Badge className="bg-emerald-500/20 text-emerald-300">{done}/{run.items.length}</Badge></CardTitle></CardHeader>
            <CardContent className="space-y-2">
              {run.items.map((item) => (
                <button key={item.id} onClick={() => flip(run, item.id)} className="flex w-full gap-3 rounded-xl bg-slate-950 p-3 text-left">
                  <CheckCircle2 className={item.completed ? "text-emerald-400" : "text-slate-600"} />
                  <span className={item.completed ? "text-slate-500 line-through" : ""}>{item.label}</span>
                </button>
              ))}
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}

function TaskBoard() {
  const [tasks, setTasks] = useState(storageService.getYardTasks());
  const [text, setText] = useState("");
  const [assignee, setAssignee] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [priority, setPriority] = useState<TaskPriority>("NORMAL");
  const reload = () => setTasks(storageService.getYardTasks());
  const add = () => {
    if (!text.trim()) return;
    storageService.saveYardTask({ id: `task-${Date.now()}`, title: text.trim(), assigneeName: assignee.trim() || undefined, dueDate: dueDate || undefined, priority, status: "TODO", createdAt: new Date().toISOString() });
    setText("");
    setAssignee("");
    setDueDate("");
    reload();
  };
  const next = (task: YardTask) => {
    const status: TaskStatus = task.status === "TODO" ? "IN_PROGRESS" : task.status === "IN_PROGRESS" ? "DONE" : "TODO";
    storageService.saveYardTask({ ...task, status });
    reload();
  };
  const labels: Record<TaskStatus, string> = { TODO: "To do", IN_PROGRESS: "Working", DONE: "Done" };
  return (
    <div className="mt-5">
      <div className="mb-4 grid gap-2 md:grid-cols-4">
        <Input value={text} onChange={(event) => setText(event.target.value)} placeholder="Add a task for the yard…" className="border-slate-700 bg-slate-900 md:col-span-1" />
        <Input value={assignee} onChange={(event) => setAssignee(event.target.value)} placeholder="Assignee" className="border-slate-700 bg-slate-900" />
        <Input type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} aria-label="Due date" className="border-slate-700 bg-slate-900" />
        <div className="flex gap-2">
          <select className="h-10 flex-1 rounded-md border border-slate-700 bg-slate-900 px-3" value={priority} onChange={(event) => setPriority(event.target.value as TaskPriority)}>
            <option value="LOW">Low</option>
            <option value="NORMAL">Normal</option>
            <option value="HIGH">High</option>
          </select>
          <Button onClick={add} className="bg-emerald-600"><Plus className="h-4 w-4" /></Button>
        </div>
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        {(["TODO", "IN_PROGRESS", "DONE"] as TaskStatus[]).map((status) => (
          <Card className="rounded-2xl border-slate-800 bg-slate-900" key={status}>
            <CardHeader><CardTitle className="text-sm">{labels[status]}</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              {tasks.filter((task) => task.status === status).map((task) => (
                <div key={task.id} className="rounded-xl bg-slate-950 p-3">
                  <button onClick={() => next(task)} className="w-full text-left">
                    <p className="font-medium">{task.title}</p>
                    <p className="mt-1 text-xs text-slate-400">{task.assigneeName || "Unassigned"}{task.dueDate ? ` · due ${task.dueDate}` : ""}</p>
                  </button>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <Input defaultValue={task.assigneeName || ""} aria-label="Assignee" placeholder="Assignee" className="h-8 border-slate-700 bg-slate-900 text-xs" onBlur={(event) => { storageService.saveYardTask({ ...task, assigneeName: event.target.value.trim() || undefined }); reload(); }} />
                    <Input type="date" defaultValue={task.dueDate || ""} aria-label="Due date" className="h-8 border-slate-700 bg-slate-900 text-xs" onChange={(event) => { storageService.saveYardTask({ ...task, dueDate: event.target.value || undefined }); reload(); }} />
                  </div>
                </div>
              ))}
              {!tasks.some((task) => task.status === status) && <p className="text-sm text-slate-500">No tasks</p>}
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}

function Incidents() {
  const incidents = useQuery({ queryKey: ["incidents"], queryFn: () => workforceService.incidents() });
  return (
    <div className="mt-5 grid gap-5 lg:grid-cols-2">
      <Card className="rounded-2xl border-slate-800 bg-slate-900">
        <CardHeader><CardTitle>Report an incident or near miss</CardTitle></CardHeader>
        <CardContent><IncidentForm /></CardContent>
      </Card>
      <Card className="rounded-2xl border-slate-800 bg-slate-900">
        <CardHeader><CardTitle>Reports</CardTitle></CardHeader>
        <CardContent className="space-y-2">
          {(incidents.data?.incidents ?? []).map((incident) => (
            <div key={incident.id} className="rounded-xl bg-slate-950 p-3">
              <p className="font-bold">{incident.kind === "near_miss" ? "Near miss" : "Incident"} · {incident.occurredOn}</p>
              <p className="text-sm text-slate-300">{incident.employeeName || "Employee"}{incident.equipmentName ? ` · ${incident.equipmentName}` : ""}</p>
              <p className="text-sm text-slate-400">{incident.description}</p>
              {incident.photos.map((photo) => <a key={photo.id} className="mr-3 text-xs text-emerald-300" href={`/api/workforce/incidents/${incident.id}/photos/${photo.id}`} target="_blank" rel="noreferrer">{photo.fileName}</a>)}
            </div>
          ))}
          {incidents.data && incidents.data.incidents.length === 0 && <p className="text-sm text-slate-500">No reports yet.</p>}
        </CardContent>
      </Card>
    </div>
  );
}

function Equipment() {
  return (
    <div className="mt-5 rounded-2xl border border-slate-800 bg-slate-900 p-6">
      <h2 className="text-xl font-bold">Trucks and tools are on Fleet & Tools</h2>
      <p className="mt-2 max-w-xl text-sm text-slate-300">Service dates, daily checks, and tool checkout stay in one list so they are not split across two pages. A new machine is not overdue until it has a service date.</p>
      <Button className="mt-4 bg-emerald-600" onClick={() => { window.location.href = "/fleet"; }}><Wrench className="mr-2 h-4 w-4" />Open Fleet & Tools</Button>
    </div>
  );
}
