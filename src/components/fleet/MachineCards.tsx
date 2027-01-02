import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { learnService } from "@/services/learnService";
import type { EquipmentItem } from "@/types/scrap";
import { calendarDay, hoursAreStale, machineAttention, nextServiceSummary } from "@/utils/serviceSchedule";
import { yardMachineKind } from "@/utils/starterSchedules";
import { yardDate } from "@/utils/yardDates";

const FEATURED: Array<{ kind: ReturnType<typeof yardMachineKind>; fallback: string }> = [
  { kind: "bobcat", fallback: "Bobcat T595" },
  { kind: "track_hoe", fallback: "Track hoe" },
  { kind: "front_end_loader", fallback: "Cat loader" },
];

export function MachineCards({ equipment, onLogHours, onLogService }: {
  equipment: EquipmentItem[];
  onLogHours: (item: EquipmentItem) => void;
  onLogService: (item: EquipmentItem) => void;
}) {
  const today = yardDate(new Date());
  const guides = useQuery({ queryKey: ["learn-resources"], queryFn: () => learnService.list(), retry: false });
  const titles = new Map((guides.data?.resources ?? []).map((guide) => [guide.id, guide.title]));
  const featured = FEATURED.map((entry) => equipment.find((item) => yardMachineKind(item) === entry.kind)).filter((item): item is EquipmentItem => Boolean(item));
  const cards = featured.length ? featured : equipment.filter((item) => item.status !== "Retired").slice(0, 3);

  if (!cards.length) return null;

  return (
    <div className="grid gap-4 md:grid-cols-3">
      {cards.map((item) => {
        const attention = machineAttention(item, today);
        const next = nextServiceSummary(item, today);
        const stale = hoursAreStale(item.lastHourReadingAt, today);
        const flag = next && next.status !== "ok" ? next.label : attention.flags[0];
        const tone = attention.window === "overdue" ? "border-rose-500/50 bg-rose-500/10" : attention.window === "due_soon" ? "border-amber-500/50 bg-amber-500/10" : "border-slate-800 bg-slate-900";
        return (
          <article key={item.id} className={`rounded-2xl border p-4 shadow-lg ${tone}`}>
            <div className="flex items-start justify-between gap-2">
              <div>
                <Link to={`/fleet/${item.id}`} className="text-lg font-bold text-white hover:underline">{item.name}</Link>
                <p className="text-xs text-slate-400">{[item.make, item.model, item.year].filter(Boolean).join(" · ")}</p>
              </div>
              {item.failedPreUseCheck && <Badge variant="destructive">Failed check</Badge>}
            </div>
            <p className="mt-4 text-3xl font-black tracking-tight">{item.meterReading} <span className="text-base font-medium text-slate-400">{item.meterLabel || "hours"}</span></p>
            <p className="mt-1 text-xs text-slate-400">
              {item.lastHourReadingAt ? `Hours entered ${calendarDay(item.lastHourReadingAt) ?? item.lastHourReadingAt.slice(0, 10)}${item.lastHourReadingBy ? ` by ${item.lastHourReadingBy}` : ""}` : "Hours have not been logged in the new hour book yet"}
              {stale ? " · last reading is getting old" : ""}
            </p>
            {flag && <p className={`mt-3 text-sm font-semibold ${attention.window === "overdue" ? "text-rose-200" : "text-amber-100"}`}>{flag}</p>}
            {!flag && next && <p className="mt-3 text-sm text-slate-300">Next: {next.name}</p>}
            <div className="mt-4 grid grid-cols-2 gap-2">
              <Button className="h-12 text-base" onClick={() => onLogHours(item)}>Log hours</Button>
              <Button className="h-12 text-base" variant="secondary" onClick={() => onLogService(item)}>Log service</Button>
            </div>
            <div className="mt-3 space-y-1">
              {(item.learnResourceIds ?? []).map((id) => (
                <a key={id} className="block text-sm text-emerald-300 underline" href={`/learn/${id}`}>{titles.get(id) || "Learn document"}</a>
              ))}
            </div>
          </article>
        );
      })}
    </div>
  );
}
