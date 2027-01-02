import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { AlertTriangle, ChevronRight } from "lucide-react";
import { storageService } from "@/services/storageService";
import { workforceService } from "@/services/workforceService";
import { fleetHoursService } from "@/services/fleetHoursService";
import { machineAttention } from "@/utils/serviceSchedule";
import { yardDate } from "@/utils/yardDates";

export function YardAttention({ showFleet, showCerts }: { showFleet: boolean; showCerts: boolean }) {
  const today = yardDate(new Date());
  const [equipment, setEquipment] = useState(() => storageService.getEquipment());
  useEffect(() => storageService.subscribe("mahaffeys_equipment", () => setEquipment(storageService.getEquipment())), []);
  const machines = showFleet
    ? equipment.map((item) => ({ item, attention: machineAttention(item, today) })).filter((row) => row.item.status !== "Retired" && (row.attention.window !== "ok" || row.attention.failedPreUseCheck))
    : [];
  const expiring = useQuery({ queryKey: ["workforce-expiring"], queryFn: () => workforceService.expiring(), enabled: showCerts, retry: false });
  const dueServices = useQuery({ queryKey: ["fleet-due-services"], queryFn: () => fleetHoursService.dueServices(), enabled: showFleet, retry: false });
  const dueList = dueServices.data?.services ?? [];
  const overdueCerts = expiring.data?.overdue.length ?? 0;
  const dueSoonCerts = expiring.data?.dueSoon.length ?? 0;
  const failed = machines.filter((row) => row.attention.failedPreUseCheck);
  const overdueService = machines.filter((row) => row.attention.window === "overdue");
  const dueSoonService = machines.filter((row) => row.attention.window === "due_soon");
  if (!overdueCerts && !dueSoonCerts && !failed.length && !overdueService.length && !dueSoonService.length && !dueList.length) return null;

  return (
    <div className="grid gap-3 md:grid-cols-2">
      {showCerts && (overdueCerts > 0 || dueSoonCerts > 0) && (
        <Link to="/team?tab=employees" className={`flex items-center justify-between gap-3 rounded-2xl border p-4 ${overdueCerts ? "border-rose-500/40 bg-rose-500/10" : "border-amber-500/40 bg-amber-500/10"}`}>
          <div className="flex items-start gap-3">
            <AlertTriangle className={`mt-0.5 h-5 w-5 ${overdueCerts ? "text-rose-300" : "text-amber-300"}`} />
            <div>
              <p className={`text-sm font-bold ${overdueCerts ? "text-rose-200" : "text-amber-100"}`}>
                {overdueCerts ? `${overdueCerts} certification${overdueCerts === 1 ? "" : "s"} overdue` : `${dueSoonCerts} certification${dueSoonCerts === 1 ? "" : "s"} due soon`}
              </p>
              <p className="text-xs text-slate-300">{dueSoonCerts} due within 30 days. Open Team Ops to review the cards.</p>
            </div>
          </div>
          <ChevronRight className="h-5 w-5 text-slate-400" />
        </Link>
      )}
      {showFleet && (machines.length > 0 || dueList.length > 0) && (
        <Link to="/fleet" className={`flex items-center justify-between gap-3 rounded-2xl border p-4 ${overdueService.length || failed.length ? "border-rose-500/40 bg-rose-500/10" : "border-amber-500/40 bg-amber-500/10"}`}>
          <div className="flex items-start gap-3">
            <AlertTriangle className={`mt-0.5 h-5 w-5 ${overdueService.length || failed.length ? "text-rose-300" : "text-amber-300"}`} />
            <div>
              <p className={`text-sm font-bold ${overdueService.length || failed.length ? "text-rose-200" : "text-amber-100"}`}>
                {overdueService.length ? `${overdueService.length} machine service overdue` : failed.length ? `${failed.length} machine${failed.length === 1 ? "" : "s"} failed the pre-use check` : `${dueSoonService.length} machine service due soon`}
              </p>
              <p className="text-xs text-slate-300">{(dueList.length ? dueList.map((row) => row.label) : [...overdueService, ...dueSoonService, ...failed].map((row) => row.item.name)).slice(0, 3).join(", ")}</p>
            </div>
          </div>
          <ChevronRight className="h-5 w-5 text-slate-400" />
        </Link>
      )}
    </div>
  );
}
