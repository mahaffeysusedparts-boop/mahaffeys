import React, { useState, useEffect } from "react";
import { Navbar } from "@/components/layout/Navbar";
import { storageService } from "@/services/storageService";
import { scaleService } from "@/services/scaleService";
import { Ticket, ScaleStatus, YardSettings, ScaleConfig, ScaleWeightEvent } from "@/types/scrap";
import { useAuth } from "@/context/AuthContext";
import { Link } from "react-router-dom";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { scaleAccent } from "@/components/scale/scaleAccent";
import { IntakeChart, ticketWeight } from '@/components/dashboard/IntakeChart';
import { TicketActivity } from '@/components/dashboard/TicketActivity';
import { DayTrend } from '@/components/dashboard/DayTrend';
import { hasPageAccess, PATH_TO_PAGE_KEY } from '@/utils/pageAccess';
import {
  Scale,
  Car,
  DollarSign,
  TrendingUp,
  ShieldCheck,
  Receipt,
  Wrench,
  Activity,
  ArrowUpRight,
  Zap,
  Banknote,
  Map,
  BookOpen,
  Plus,
  RotateCcw,
  Users,
  Shield,
  ChevronRight,
  Camera,
  PhoneCall,
  Truck,
  BarChart3,
  ClipboardList,
  ScrollText,
  CalendarClock,
} from "lucide-react";
import { toast } from "sonner";
import { PhotoIntakeCard } from "@/components/photo-intake/PhotoIntakeCard";
import { YardAttention } from "@/components/dashboard/YardAttention";
import { getNmvtisStatus, shouldShowNmvtisWarning } from "@/utils/complianceUtils";
import { canOpenWorkspace } from "@/utils/workspaceSections";
import { formatUsd, moneyTone } from "@/utils/money";
import { paidTicket } from "@/utils/paidTickets";
import { isYardClosedDay, previousOpenDay, yardDate, yardWeekdayName } from "@/utils/yardDates";
import { currentVehicleSummary, type VehicleSummary } from "@/utils/yardInventory";
import { leadService, LEADS_CHANGED_EVENT } from "@/services/leadService";
import { PeopleCountPanel } from "@/components/people-counter/PeopleCountPanel";

export default function DashboardPage() {
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [scaleStatus, setScaleStatus] = useState<ScaleStatus>(scaleService.getStatus());
  const [settings, setSettings] = useState<YardSettings>(storageService.getSettings());
  const [scales, setScales] = useState<ScaleConfig[]>(scaleService.getScales());
  const [currentScaleId, setCurrentScaleId] = useState<string | null>(scaleService.getCurrentScaleId());
  const [scaleEvents, setScaleEvents] = useState<ScaleWeightEvent[]>(storageService.getScaleEvents());
  const [vehicleSummary, setVehicleSummary] = useState<VehicleSummary>(() => currentVehicleSummary());
  const [cashLogs, setCashLogs] = useState(storageService.getCashDrawerLogs());
  const [now, setNow] = useState(() => new Date());
  const [newLeadCount, setNewLeadCount] = useState(0);
  const { user, isAdmin, pendingUsersCount } = useAuth();
  const canOpen = (path: string) => {
    if (!user) return false;
    if (path === '/analytics') return canOpenWorkspace(user.role, 'analytics', settings.rolePageAccess);
    if (!PATH_TO_PAGE_KEY[path]) return false;
    if (['/settings', '/users', '/server-admin'].includes(path) && !isAdmin) return false;
    return hasPageAccess(user.role, PATH_TO_PAGE_KEY[path], settings.rolePageAccess);
  };
  const leadsAllowed = canOpen("/leads");

  const syncScaleState = () => {
    setScales(scaleService.getScales());
    setCurrentScaleId(scaleService.getCurrentScaleId());
  };

  useEffect(() => {
    setTickets(storageService.getTickets());
    setSettings(storageService.getSettings());
    syncScaleState();
    const stopWall = scaleService.requestScaleWallPolling();
    const scaleUnsub = scaleService.subscribe((s) => setScaleStatus(s));
    // Live cross-workstation sync: scale edits made elsewhere (or journal
    // events recorded on other stations) appear here without a refresh.
    const settingsUnsub = storageService.subscribe("mahaffeys_settings", () => {
      scaleService.reloadScales();
      syncScaleState();
      setSettings(storageService.getSettings());
    });
    const eventsUnsub = storageService.subscribe("mahaffeys_scale_events", () => {
      setScaleEvents(storageService.getScaleEvents());
    });
    const dataUnsubscribers = ['mahaffeys_tickets', 'mahaffeys_pull_yard_vehicles', 'mahaffeys_cash_drawer', 'mahaffeys_nmvtis_logs'].map(key => storageService.subscribe(key, () => {
      setTickets(storageService.getTickets());
      setVehicleSummary(currentVehicleSummary());
      setCashLogs(storageService.getCashDrawerLogs());
      setNow(new Date());
    }));
    const clock = window.setInterval(() => setNow(new Date()), 60_000);
    return () => {
      stopWall();
      scaleUnsub();
      settingsUnsub();
      eventsUnsub();
      dataUnsubscribers.forEach(unsubscribe => unsubscribe());
      window.clearInterval(clock);
    };
  }, []);

  useEffect(() => {
    if (!leadsAllowed) {
      setNewLeadCount(0);
      return;
    }
    let cancelled = false;
    const loadNewLeads = async () => {
      try {
        const result = await leadService.list({ pageSize: 1 });
        if (!cancelled) setNewLeadCount(result.newCount);
      } catch {
        // Keep the last count. The Leads page shows a load error.
      }
    };
    void loadNewLeads();
    const timer = window.setInterval(() => void loadNewLeads(), 20000);
    const refresh = () => void loadNewLeads();
    window.addEventListener(LEADS_CHANGED_EVENT, refresh);
    window.addEventListener("focus", refresh);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener(LEADS_CHANGED_EVENT, refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [leadsAllowed]);

  const completedTickets = tickets.filter((t) => t.status === "COMPLETED");

  const todayKey = yardDate(now);
  const baselineDay = previousOpenDay(now);
  const baselineKey = yardDate(baselineDay);
  const baselineLabel = yardWeekdayName(baselineDay);
  const closedToday = isYardClosedDay(now);
  const onYardDay = (value: string, key: string) => yardDate(value) === key;

  const todayTickets = completedTickets.filter((t) => onYardDay(t.createdAt, todayKey));
  const baselineTickets = completedTickets.filter(t => onYardDay(t.createdAt, baselineKey));
  const payoutOn = (key: string) => tickets.reduce((total, ticket) => {
    const paid = paidTicket(ticket);
    return paid && yardDate(paid.at) === key ? total + paid.amount : total;
  }, 0);
  const yesterdayPayout = payoutOn(baselineKey);
  const yesterdayWeight = baselineTickets.reduce((total, t) => total + ticketWeight(t), 0);
  const yesterdayCars = tickets.filter(t => t.ticketType === 'CAR_SALVAGE' && t.status !== 'VOIDED' && onYardDay(t.createdAt, baselineKey)).length;

  // Cars brought in includes intake still awaiting completion.
  const carsBroughtInToday = tickets.filter(
    (t) => t.ticketType === "CAR_SALVAGE" && t.status !== "VOIDED" && onYardDay(t.createdAt, todayKey),
  );

  // Calculate Key KPIs
  const totalTodayPayout = payoutOn(todayKey);
  const totalLifetimePayout = tickets.reduce((total, ticket) => total + (paidTicket(ticket)?.amount ?? 0), 0);

  const totalScrapLbsToday = todayTickets.reduce((acc, t) => {
    if (t.ticketType === "CAR_SALVAGE" && t.carRecord) {
      return acc + t.carRecord.vehicleWeightLbs;
    } else if (t.scrapLines) {
      return acc + t.scrapLines.reduce((lAcc, l) => lAcc + l.billableWeight, 0);
    }
    return acc;
  }, 0);

  const carsStagedToday = carsBroughtInToday.length;
  const currentCashBalance = cashLogs.length > 0 ? cashLogs[0].balanceAfter : 0;

  const handleZeroScale = () => {
    void scaleService.setZero()
      .then((record) => toast.success(`Scale zeroed by ${record.setBy}`))
      .catch((error) => toast.error(error instanceof Error ? error.message : "Could not save the scale zero"));
  };

  const currentScale = scales.find((s) => s.id === currentScaleId) ?? null;
  const activeAccent = scaleAccent(currentScale?.accentColor);
  const scaleWall = scaleService.getAllScaleStatuses();
  const recentScaleEvents = scaleEvents.slice(0, 8);
  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans">
      <Navbar />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        
        {/* Hero Banner */}
        <div className="relative bg-slate-900 p-6 sm:p-8 rounded-3xl border border-emerald-800/50 shadow-2xl overflow-hidden">
          <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="space-y-2 max-w-2xl">
              <div className="flex flex-wrap items-center gap-2">
                <Badge className="bg-emerald-500/20 text-emerald-300 border-emerald-500/40 text-xs font-mono uppercase tracking-widest px-3 py-1">
                  Mahaffey's
                </Badge>
                <Badge className="bg-amber-500/20 text-amber-300 border-amber-500/40 text-xs font-mono">
                  LIVE YARD OPERATIONS
                </Badge>
              </div>
              <h1 className="text-3xl sm:text-4xl font-extrabold text-white tracking-tight font-mono">
                {settings.yardName}
              </h1>
              <p className="text-slate-400 text-xs sm:text-sm leading-relaxed">
                Industrial Scrap Metal Scale Management, Pull-A-Part Auto Salvage Staging & State NMVTIS Compliance Control.
              </p>
            </div>

            {/* Quick Action Launchers */}
            <div className="flex flex-col sm:flex-row items-center gap-3 shrink-0">
              <Link to="/intake" className="w-full sm:w-auto">
                <Button className="w-full sm:w-auto bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-xs px-5 h-11 gap-2 shadow-lg shadow-emerald-950">
                  <Plus className="w-4 h-4" /> Start New Intake
                </Button>
              </Link>

              <Link to="/operations" className="w-full sm:w-auto">
                <Button variant="outline" className="w-full sm:w-auto border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs h-11 gap-2">
                  <Activity className="w-4 h-4 text-amber-400" /> Open Operations
                </Button>
              </Link>

              {leadsAllowed && (
                <Link to="/leads" className="w-full sm:w-auto">
                  <Button
                    variant="outline"
                    aria-label={newLeadCount > 0 ? `Car Leads, ${newLeadCount} new` : "Car Leads"}
                    className="w-full sm:w-auto border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 text-amber-100 font-bold text-xs h-11 gap-2"
                  >
                    <PhoneCall className="w-4 h-4 text-amber-300" />
                    Car Leads
                    {newLeadCount > 0 ? (
                      <span className="bg-amber-400 text-slate-950 font-extrabold text-[10px] min-w-5 h-5 px-1.5 rounded-full inline-flex items-center justify-center">
                        {newLeadCount}
                      </span>
                    ) : null}
                  </Button>
                </Link>
              )}
            </div>
          </div>
        </div>

        {/* Scale Selector */}
        <Card className="bg-slate-900 border-slate-800 text-white shadow-xl">
          <CardContent className="p-4 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-2xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                <Scale className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-400">
                    ACTIVE SCALE
                  </span>
                  <Badge
                    variant="outline"
                    className={
                      scaleStatus.connected
                        ? 'bg-emerald-950 text-emerald-300 border-emerald-500/40 text-[10px] font-mono uppercase'
                        : 'bg-red-950 text-red-300 border-red-500/40 text-[10px] font-mono uppercase'
                    }
                  >
                    {scaleStatus.connected ? 'CONNECTED' : 'OFFLINE'}
                  </Badge>
                </div>
                <p className="text-sm font-bold text-white mt-0.5 font-mono">
                  {currentScale
                    ? currentScale.name + (currentScale.location ? ' · ' + currentScale.location : '')
                    : 'No scale connected'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3 w-full sm:w-auto">
              <Select
                value={currentScaleId || 'none'}
                onValueChange={(val) => {
                  const id = val === 'none' ? null : val;
                  const next = scales.find((s) => s.id === id);
                  scaleService.setCurrentScale(id);
                  setCurrentScaleId(id);
                  setScales(scaleService.getScales());
                  toast.success(next ? 'Switched to scale: ' + next.name : 'Scale disconnected');
                }}
              >
                <SelectTrigger className="w-full sm:w-64 gap-2 border-slate-700 bg-slate-800 text-white text-xs">
                  <span className={`h-2 w-2 shrink-0 rounded-full ${activeAccent.dot}`} />
                  <SelectValue placeholder="Select a scale" />
                </SelectTrigger>
                <SelectContent className="border-slate-700 bg-slate-900 text-white">
                  <SelectItem value="none">No Scale</SelectItem>
                  {scales.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      <span className="flex items-center gap-2">
                        <span className={`h-2 w-2 rounded-full ${scaleAccent(s.accentColor).dot}`} />
                        {s.name}
                        {s.location ? ' (' + s.location + ')' : ''}
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Link to="/settings#scales" className="shrink-0">
                <Button variant="outline" size="sm" className="border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs">
                  Configure Scales
                </Button>
              </Link>
            </div>
          </CardContent>
        </Card>

        {/* Live Scale Weight HUD Indicator Banner */}
        <Card className="bg-slate-900 border-2 border-emerald-500/30 text-white shadow-xl">
          <CardContent className="p-4 sm:p-5 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="p-3.5 rounded-2xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                <Activity className="w-7 h-7 animate-pulse" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-mono font-bold uppercase tracking-wider text-slate-400">
                    SCALE HARDWARE STATUS
                  </span>
                  <Badge
                    variant="outline"
                    className={`text-[10px] font-mono uppercase ${
                      scaleStatus.connected && scaleStatus.isStable
                        ? "bg-emerald-950 text-emerald-300 border-emerald-500/40"
                        : "bg-amber-950 text-amber-300 border-amber-500/40"
                    }`}
                  >
                    {!scaleStatus.connected ? 'OFFLINE' : scaleStatus.isStable ? "STABLE" : "MOTION"}
                  </Badge>
                </div>
                <div className="flex flex-wrap items-baseline gap-2 mt-0.5 font-mono">
                  <span className="text-3xl font-black text-emerald-400">
                    {scaleStatus.connected ? scaleStatus.netWeight.toLocaleString() : '—'}
                  </span>
                  <span className="text-base font-bold text-slate-400 uppercase">
                    {scaleStatus.unit} NET
                  </span>
                  <Badge
                    variant="outline"
                    className={`ml-2 text-[10px] font-mono ${activeAccent.chipBorder} ${activeAccent.chipBg} ${activeAccent.chipText}`}
                  >
                    {currentScale
                      ? currentScale.name + (currentScale.location ? ' · ' + currentScale.location : '')
                      : 'No scale selected'}
                  </Badge>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <Button
                size="sm"
                variant="outline"
                onClick={handleZeroScale}
                disabled={!scaleStatus.connected}
                className="border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5 text-slate-400" /> Zero Scale
              </Button>
              <Link to="/intake">
                <Button size="sm" className="bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold gap-1.5">
                  <Scale className="w-3.5 h-3.5" /> Scrap Metal Scale
                </Button>
              </Link>
            </div>
          </CardContent>
        </Card>

        {/* Scale Activity — live journal strip */}
        <Card className="bg-slate-900 border-slate-800 text-white shadow-xl">
          <CardHeader className="py-4 px-6 bg-slate-950/60 border-b border-slate-800 flex items-center justify-between">
            <CardTitle className="text-base font-bold text-white flex items-center gap-2">
              <ScrollText className="w-5 h-5 text-rose-400" /> Scale Activity — Last 8 Events
            </CardTitle>
            <Link to="/scale-log" className="text-xs text-amber-400 hover:underline flex items-center gap-1 font-semibold">
              Scale activity <ChevronRight className="w-4 h-4" />
            </Link>
          </CardHeader>
          <CardContent className="p-0">
            {recentScaleEvents.length === 0 ? (
              <div className="px-6 py-6 text-center text-xs text-slate-500 font-mono">
                No platform activity detected yet — loads crossing any scale will appear here automatically.
              </div>
            ) : (
              <div className="divide-y divide-slate-800/80">
                {recentScaleEvents.map((event) => {
                  const scale = scales.find((s) => s.id === event.scaleId);
                  const dot = scaleAccent(scale?.accentColor).dot;
                  return (
                    <div key={event.id} className="px-6 py-2.5 flex items-center justify-between text-xs font-mono">
                      <div className="flex items-center gap-3 min-w-0">
                        <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${dot}`} />
                        <span className="font-bold text-white truncate">{event.scaleName}</span>
                        <span className="text-slate-500">
                          {new Date(event.detectedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
                        </span>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="text-slate-400">
                          Gross <span className="font-bold text-slate-200">{event.grossAfterLbs.toLocaleString()}</span> LBS
                        </span>
                        <Badge
                          className={`font-mono text-[10px] ${
                            event.direction === "ADDED"
                              ? "border border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                              : "border border-amber-500/40 bg-amber-500/15 text-amber-300"
                          }`}
                        >
                          {event.direction === "ADDED" ? "+" : "−"}{event.deltaLbs.toLocaleString()} LBS {event.direction === "ADDED" ? "ON" : "OFF"}
                        </Badge>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Scale Wall — live status of every configured platform */}
        {scales.length > 0 && (
          <Card className="bg-slate-900 border-slate-800 text-white shadow-xl">
            <CardHeader className="py-4 px-6 bg-slate-950/60 border-b border-slate-800">
              <CardTitle className="text-base font-bold text-white flex items-center gap-2">
                <Activity className="w-5 h-5 text-sky-400" /> Scale Wall — All Platforms
              </CardTitle>
              <CardDescription className="text-xs text-slate-400 mt-0.5">
                Live status of every platform in the yard, regardless of which one is active.
              </CardDescription>
            </CardHeader>
            <CardContent className="p-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {scaleWall.map((entry) => {
                  const isActive = entry.scaleId === currentScaleId;
                  const accent = scaleAccent(scales.find((s) => s.id === entry.scaleId)?.accentColor);
                  return (
                    <div
                      key={entry.scaleId}
                      className={`rounded-xl border p-3 space-y-2 ${
                        isActive ? "border-emerald-500/60 bg-emerald-950/30 ring-1 ring-emerald-500/40" : "border-slate-800 bg-slate-950"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${accent.dot}`} />
                          <span className="text-sm font-bold text-white truncate">{entry.name}</span>
                        </div>
                        {isActive && (
                          <Badge className="shrink-0 bg-emerald-500 font-mono text-[9px] font-black text-slate-950">ACTIVE</Badge>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-400 font-mono truncate">
                        {entry.location || "No location set"} · {entry.connectionType.replace("_", " ")}
                      </p>
                      <div className="flex items-baseline justify-between font-mono">
                        <span className={`text-2xl font-black ${entry.connected ? "text-emerald-400" : "text-slate-500"}`}>
                          {entry.weight.toLocaleString()}
                        </span>
                        <span className="text-[10px] text-slate-500 uppercase">{entry.unit}</span>
                      </div>
                      <Badge
                        className={`font-mono text-[9px] uppercase ${
                          entry.connected
                            ? "border border-emerald-500/40 bg-emerald-950 text-emerald-300"
                            : "border border-slate-700 bg-slate-900 text-slate-400"
                        }`}
                      >
                        {entry.connected ? (entry.isStable ? "CONNECTED · STABLE" : "CONNECTED · MOTION") : "OFFLINE"}
                      </Badge>
                    </div>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        )}

        <PhotoIntakeCard />
        <YardAttention showFleet={canOpen("/fleet")} showCerts={user?.role === "admin" || user?.role === "yard_manager"} />

        {/* NMVTIS cadence alert tile — amber when due soon, rose when overdue */}
        {(() => {
          const nmvtisStatus = getNmvtisStatus(storageService.getNMVTISLogs(), settings);
          const nmvtisPending = tickets.filter(
            (t) =>
              t.ticketType === "CAR_SALVAGE" &&
              t.carRecord &&
              !(t.complianceCaptures?.nmvtisReported || t.carRecord.complianceCaptures?.nmvtisReported),
          ).length;
          if (!shouldShowNmvtisWarning(nmvtisStatus, nmvtisPending)) return null;
          return (
            <Link
              to="/compliance"
              className={`flex items-center justify-between gap-4 rounded-2xl border p-4 transition-colors ${
                nmvtisStatus.isOverdue
                  ? "border-rose-500/40 bg-rose-500/10 hover:bg-rose-500/20"
                  : "border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20"
              }`}
            >
              <div className="flex items-center gap-3">
                <CalendarClock
                  className={`w-5 h-5 shrink-0 ${nmvtisStatus.isOverdue ? "text-rose-400 animate-pulse" : "text-amber-400"}`}
                />
                <div>
                  <p className={`text-sm font-bold ${nmvtisStatus.isOverdue ? "text-rose-300" : "text-amber-200"}`}>
                    NMVTIS report due {nmvtisStatus.dueDate.toLocaleDateString()} — {nmvtisPending} vehicle
                    {nmvtisPending === 1 ? "" : "s"} pending
                  </p>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    {nmvtisStatus.isOverdue
                      ? `Overdue by ${Math.abs(nmvtisStatus.daysUntilDue)} day${Math.abs(nmvtisStatus.daysUntilDue) === 1 ? "" : "s"} — federal reporting requirement`
                      : "Open the compliance hub to report the pending batch"}
                  </p>
                </div>
              </div>
              <ChevronRight className="w-5 h-5 text-slate-500 shrink-0" />
            </Link>
          );
        })()}

        {/* Top KPI Cards Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          
          {/* Card 1: Today Cash Payouts */}
          <Card className="bg-slate-900 border-slate-800 text-white shadow-xl">
            <CardContent className="p-5 flex items-center justify-between">
              <div>
                <p className="text-xs text-slate-400 font-bold uppercase tracking-wider">Today's Cash Payouts</p>
                <p className={`text-3xl font-black font-mono mt-1 ${moneyTone(totalTodayPayout, "text-emerald-400")}`}>
                  {formatUsd(totalTodayPayout)}
                </p>
                <p className={`text-[11px] font-mono mt-1 ${moneyTone(totalLifetimePayout, "text-slate-400")}`}>
                  Lifetime: {formatUsd(totalLifetimePayout)}
                </p>
                <DayTrend current={totalTodayPayout} previous={yesterdayPayout} closedToday={closedToday} baselineLabel={baselineLabel} />
              </div>
              <div className="p-3 rounded-2xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                <DollarSign className="w-7 h-7" />
              </div>
            </CardContent>
          </Card>

          {/* Card 2: Today Tonnage Processed */}
          <Card className="bg-slate-900 border-slate-800 text-white shadow-xl">
            <CardContent className="p-5 flex items-center justify-between">
              <div>
                <p className="text-xs text-slate-400 font-bold uppercase tracking-wider">Tonnage Processed</p>
                <p className="text-3xl font-black text-amber-300 font-mono mt-1">
                  {(totalScrapLbsToday / 2000).toFixed(2)} <span className="text-sm font-normal text-slate-400">Tons</span>
                </p>
                <p className="text-[11px] text-slate-400 font-mono mt-1">
                  {totalScrapLbsToday.toLocaleString()} LBS Today
                </p>
                <DayTrend current={totalScrapLbsToday} previous={yesterdayWeight} closedToday={closedToday} baselineLabel={baselineLabel} />
              </div>
              <div className="p-3 rounded-2xl bg-amber-500/10 text-amber-400 border border-amber-500/20">
                <Scale className="w-7 h-7" />
              </div>
            </CardContent>
          </Card>

          {/* Card 3: Cars Brought In Today */}
          <Card className="bg-slate-900 border-slate-800 text-white shadow-xl">
            <CardContent className="p-5 flex items-center justify-between">
              <div>
                <p className="text-xs text-slate-400 font-bold uppercase tracking-wider">Cars Brought In Today</p>
                <p className="text-3xl font-black text-sky-400 font-mono mt-1">
                  {carsStagedToday} <span className="text-sm font-normal text-slate-400">Cars</span>
                </p>
                <p className="text-[11px] text-slate-400 font-mono mt-1">
                  {vehicleSummary.onLot.toLocaleString()} on the lot
                </p>
                <p className="text-[10px] text-slate-500 mt-0.5">
                  {vehicleSummary.available.toLocaleString()} ready · {vehicleSummary.pending.toLocaleString()} processing · {vehicleSummary.crushed.toLocaleString()} crushed
                </p>
                <DayTrend current={carsStagedToday} previous={yesterdayCars} closedToday={closedToday} baselineLabel={baselineLabel} />
              </div>
              <div className="p-3 rounded-2xl bg-sky-500/10 text-sky-400 border border-sky-500/20">
                <Car className="w-7 h-7" />
              </div>
            </CardContent>
          </Card>

          {/* Card 4: Paymaster Cash Vault */}
          <Card className="bg-slate-900 border-slate-800 text-white shadow-xl">
            <CardContent className="p-5 flex items-center justify-between">
              <div>
                <p className="text-xs text-slate-400 font-bold uppercase tracking-wider">Cash Drawer</p>
                <p className={`text-3xl font-black font-mono mt-1 ${moneyTone(currentCashBalance, "text-purple-300")}`}>
                  {formatUsd(currentCashBalance)}
                </p>
                <p className="text-[11px] text-slate-300 font-semibold mt-1">
                  {cashLogs.length > 0 ? 'Latest recorded drawer balance' : 'No drawer transactions recorded'}
                </p>
              </div>
              <div className="p-3 rounded-2xl bg-purple-500/10 text-purple-400 border border-purple-500/20">
                <Banknote className="w-7 h-7" />
              </div>
            </CardContent>
          </Card>

        </div>

        {(user?.role === "admin" || user?.role === "yard_manager") && <PeopleCountPanel canCorrect />}

        {/* Charts Section */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          
          <IntakeChart tickets={tickets} now={now} />

          {/* Module Launchers Grid */}
          <Card className="bg-slate-900 border-slate-800 text-white shadow-xl flex flex-col justify-between">
            <CardHeader className="py-4 px-6 bg-slate-950/60 border-b border-slate-800">
              <CardTitle className="text-base font-bold text-white flex items-center gap-2">
                <Zap className="w-5 h-5 text-amber-400" /> Yard Station Quick Launchers
              </CardTitle>
            </CardHeader>

            <CardContent className="p-4 space-y-2">
              {[
                { title: "Bin Inspection", path: "/bin-inspection", icon: ClipboardList, color: "text-teal-300" },
                { title: "Operations", path: "/operations", icon: Activity, color: "text-emerald-400" },
                { title: "Scrap Metal Scale", path: "/intake", icon: Scale, color: "text-emerald-400" },
                { title: "Public Inventory", path: "/inventory", icon: Car, color: "text-amber-400" },
                { title: "Junk Yard Cars", path: "/pull-a-part", icon: Wrench, color: "text-sky-400" },
                { title: "Car Leads", path: "/leads", icon: PhoneCall, color: "text-amber-300" },
                { title: "Compliance & NMVTIS", path: "/compliance", icon: ShieldCheck, color: "text-purple-400" },
                { title: "IP Cameras", path: "/cameras", icon: Camera, color: "text-sky-400" },
                { title: "Cash Drawer", path: "/cash-drawer", icon: Banknote, color: "text-emerald-400" },
                { title: "Yard Map", path: "/yard-map", icon: Map, color: "text-blue-400" },
                { title: "Mill Shipments", path: "/shipments", icon: Truck, color: "text-emerald-400" },
                { title: "Scale activity", path: "/scale-log", icon: ScrollText, color: "text-rose-400" },
                { title: "Analytics", path: "/analytics", icon: BarChart3, color: "text-amber-400" },
                { title: "Team Ops", path: "/team", icon: ClipboardList, color: "text-sky-400" },
                { title: "Learn", path: "/learn", icon: BookOpen, color: "text-emerald-300" },
                ...(isAdmin
                  ? [{ title: `User Access (${pendingUsersCount} pending)`, path: "/users", icon: Shield, color: "text-amber-400" }]
                  : []),
              ].filter(item => canOpen(item.path)).map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.path}
                    to={item.path}
                    className="p-2.5 bg-slate-950 hover:bg-slate-800 rounded-xl border border-slate-800/80 flex items-center justify-between text-xs font-semibold transition-colors group"
                  >
                    <div className="flex items-center gap-2.5">
                      <Icon className={`w-4 h-4 ${item.color}`} />
                      <span className="text-slate-200 group-hover:text-white">{item.title}</span>
                      {item.path === "/leads" && newLeadCount > 0 ? (
                        <span className="bg-amber-400 text-slate-950 font-extrabold text-[10px] min-w-5 h-5 px-1.5 rounded-full inline-flex items-center justify-center">
                          {newLeadCount}
                        </span>
                      ) : null}
                    </div>
                    <ArrowUpRight className="w-4 h-4 text-slate-500 group-hover:text-amber-400 transition-colors" />
                  </Link>
                );
              })}
            </CardContent>
          </Card>

        </div>

        <TicketActivity tickets={tickets} now={now} canOpenTickets={canOpen('/tickets')} />

      </main>
    </div>
  );
}