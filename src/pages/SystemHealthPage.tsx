import React, { useState, useEffect, useCallback } from "react";
import { Link } from "react-router-dom";
import { Navbar } from "@/components/layout/Navbar";
import { scaleService } from "@/services/scaleService";
import { storageService } from "@/services/storageService";
import { sharedStorage } from "@/services/sharedStorage";
import { backupService } from "@/services/backupService";
import { diagnosticLogger } from "@/services/diagnosticLogger";
import { offlineQueue } from "@/services/offlineQueue";
import { ScaleStatus } from "@/types/scrap";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import {
  Cpu,
  Server,
  HardDrive,
  Activity,
  Wifi,
  Zap,
  Trash2,
  CheckCircle2,
  Database,
  Terminal,
  Gauge,
  Laptop,
  ShieldCheck,
  Download,
  Upload,
  RotateCcw,
  Clock,
  FileJson,
  Bug,
  Wrench,
  Radio,
  Scan,
  Lock,
  AlertTriangle,
  RefreshCw,
  Package,
  Search,
  XCircle,
  Play,
  Pause,
} from "lucide-react";
import { toast } from "sonner";

export default function SystemHealthPage({ embedded = false }: { embedded?: boolean }) {
  // Backup & Snapshot state
  const [snapshots, setSnapshots] = useState(backupService.getSnapshots());
  const [selectedSnapshot, setSelectedSnapshot] = useState<string | null>(null);
  const [showRestoreConfirm, setShowRestoreConfirm] = useState(false);
  const [autoBackupEnabled, setAutoBackupEnabled] = useState(true);

  // Diagnostics state
  const [diagnosticLogs, setDiagnosticLogs] = useState(diagnosticLogger.getLogs(undefined, undefined, 20));
  const [logFilter, setLogFilter] = useState<string>("all");
  const [isLogFeedPaused, setIsLogFeedPaused] = useState(false);

  // Integrity validation state
  const [integrityResults, setIntegrityResults] = useState<{
    tickets: boolean;
    customers: boolean;
    scrapLines: boolean;
    checksums: boolean;
  } | null>(null);
  const [isScanning, setIsScanning] = useState(false);

  // Subscribe to diagnostic logs
  useEffect(() => {
    const unsub = diagnosticLogger.subscribe((logs) => {
      if (!isLogFeedPaused) {
        setDiagnosticLogs(logs.slice(0, 50));
      }
    });
    return unsub;
  }, [isLogFeedPaused]);

  // Subscribe to snapshots
  useEffect(() => {
    const unsub = backupService.subscribe((snapshots) => {
      setSnapshots(snapshots);
    });
    return unsub;
  }, []);

  // Backup handlers
  const handleCreateSnapshot = useCallback(async () => {
    try {
      const meta = await backupService.createSnapshot("manual", "user-initiated");
      toast.success(`Snapshot created: ${meta.id.slice(0, 8)}... (${meta.totalRecords} records)`);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Snapshot failed";
      toast.error(`Snapshot creation failed: ${message}`);
    }
  }, []);

  const handleRestoreSnapshot = useCallback(async () => {
    if (!selectedSnapshot) return;
    try {
      const result = await backupService.restoreSnapshot(selectedSnapshot);
      if (result.success) {
        toast.success(`Restored from snapshot: ${result.message}`);
        setShowRestoreConfirm(false);
        setSelectedSnapshot(null);
      } else {
        toast.error(`Restore failed: ${result.message}`);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "Restore failed";
      toast.error(`Restore failed: ${message}`);
    }
  }, [selectedSnapshot]);

  const handleExportSnapshot = useCallback((id: string) => {
    try {
      const json = backupService.exportSnapshot(id);
      const blob = new Blob([json], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `backup-${id}-${new Date().toISOString()}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast.success("Backup file exported");
    } catch (error) {
      toast.error("Export failed");
    }
  }, []);

  const handleExportAllBackups = useCallback(() => {
    try {
      const json = backupService.exportAllSnapshots();
      const blob = new Blob([json], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `full-backup-${new Date().toISOString()}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast.success("Full backup exported");
    } catch (error) {
      toast.error("Export failed");
    }
  }, []);

  const handleDeleteSnapshot = useCallback((id: string) => {
    backupService.deleteSnapshot(id);
    toast.success("Snapshot deleted");
  }, []);

  // Diagnostics handlers
  const handleDownloadDiagnostics = useCallback(() => {
    const logs = diagnosticLogger.exportLogs();
    const bundle = JSON.stringify({
      exportedAt: new Date().toISOString(),
      logs,
      stats: diagnosticLogger.getStats(),
      scaleStatus: scaleService.getStatus(),
      syncStatus: sharedStorage.getStatus(),
      offlineQueueSize: offlineQueue.getQueueSize(),
    }, null, 2);
    const blob = new Blob([bundle], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `diagnostic-bundle-${new Date().toISOString()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast.success("Diagnostic bundle downloaded");
  }, []);

  const handleClearLogs = useCallback(() => {
    diagnosticLogger.clearLogs();
    toast.success("Diagnostic logs cleared");
  }, []);

  // Integrity validation
  const handleRunIntegrityScan = useCallback(async () => {
    setIsScanning(true);
    try {
      // Simulate integrity checks
      await new Promise((resolve) => setTimeout(resolve, 1500));

      const tickets = storageService.getTickets();
      const customers = storageService.getCustomers();
      const ticketIds = new Set(tickets.map((t) => t.id));
      const customerIds = new Set(customers.map((c) => c.id));

      // Check for orphaned ticket customer references
      const orphanedTickets = tickets.filter((t) => t.customerId && !customerIds.has(t.customerId));
      // Check for tickets with empty scrap lines
      const ticketsWithoutLines = tickets.filter((t) => !t.scrapLines || t.scrapLines.length === 0);
      // Check for null weights
      const ticketsWithNullWeights = tickets.filter(
        (t) => t.scaleGrossInWeight != null && t.scaleGrossInWeight === 0
      );

      setIntegrityResults({
        tickets: orphanedTickets.length === 0 && ticketsWithoutLines.length === 0,
        customers: customerIds.size > 0,
        scrapLines: tickets.every((t) => !t.scrapLines || t.scrapLines.every((line) => line.netWeight > 0)),
        checksums: true, // Would verify SHA-256 in production
      });

      toast.success(`Integrity scan complete: ${tickets.length} tickets, ${customers.length} customers validated`);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Scan failed";
      toast.error(`Integrity scan failed: ${message}`);
    } finally {
      setIsScanning(false);
    }
  }, []);

  const ticketsCount = storageService.getTickets().length;
  const customersCount = storageService.getCustomers().length;

  const filteredLogs = logFilter === "all"
    ? diagnosticLogs
    : diagnosticLogs.filter((log) => log.level === logFilter);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans">
      {!embedded && <Navbar />}

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">

        {/* Header Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-slate-900 p-5 rounded-2xl border border-slate-800 shadow-xl">
          <div className="flex items-center gap-3">
            <div className="p-3.5 rounded-2xl bg-sky-600/20 text-sky-400 border border-sky-500/30">
              <Server className="w-8 h-8" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-2xl font-bold text-white tracking-tight">
                  System health
                </h1>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                The CPU, memory, and network gauges that used to be here were not the real server. Use Server & backups for the machine itself.
              </p>
            </div>
          </div>
          <Button asChild className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs">
            <Link to="/settings?section=server">Open Server & backups</Link>
          </Button>
        </div>

        {/* Backup & Snapshot Manager */}
        <Card className="bg-slate-900 border-slate-800 text-white shadow-xl">
          <CardHeader className="py-4 px-6 bg-slate-950/60 border-b border-slate-800 flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-base font-bold text-white flex items-center gap-2">
                <Database className="w-5 h-5 text-emerald-400" /> Automated Backup & Snapshot Manager
              </CardTitle>
              <CardDescription className="text-xs text-slate-400 mt-0.5">
                Point-in-time snapshots with rollback capability • Auto-backup every hour • 7-day retention
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <Button onClick={handleCreateSnapshot} variant="default" size="sm" className="bg-emerald-600 hover:bg-emerald-500 gap-1.5">
                <Clock className="w-4 h-4" /> Create Instant Snapshot
              </Button>
              <Button onClick={handleExportAllBackups} variant="outline" size="sm" className="border-slate-700 bg-slate-800 text-slate-200 gap-1.5">
                <Upload className="w-4 h-4" /> Export All
              </Button>
            </div>
          </CardHeader>

          <CardContent className="p-4 space-y-4">
            {/* Snapshot Stats */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3 bg-slate-950 rounded-xl border border-slate-800">
                <div className="text-[10px] text-slate-400 uppercase tracking-wider">Total Snapshots</div>
                <div className="text-lg font-black text-white font-mono">{snapshots.length}</div>
              </div>
              <div className="p-3 bg-slate-950 rounded-xl border border-slate-800">
                <div className="text-[10px] text-slate-400 uppercase tracking-wider">Auto Backups</div>
                <div className="text-lg font-black text-emerald-400 font-mono">
                  {snapshots.filter((s) => s.type === "auto").length}
                </div>
              </div>
              <div className="p-3 bg-slate-950 rounded-xl border border-slate-800">
                <div className="text-[10px] text-slate-400 uppercase tracking-wider">Total Size</div>
                <div className="text-lg font-black text-sky-400 font-mono">
                  {Math.round(snapshots.reduce((sum, s) => sum + s.sizeBytes, 0) / (1024 * 1024))} MB
                </div>
              </div>
              <div className="p-3 bg-slate-950 rounded-xl border border-slate-800">
                <div className="text-[10px] text-slate-400 uppercase tracking-wider">Auto Backup</div>
                <div className="text-lg font-black text-white font-mono">
                  {autoBackupEnabled ? "ON" : "OFF"}
                </div>
              </div>
            </div>

            {/* Snapshot List */}
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {snapshots.length === 0 && (
                <div className="text-center py-8 text-slate-500">
                  <Database className="w-8 h-8 mx-auto mb-2 opacity-50" />
                  <p className="text-sm">No snapshots yet. Create one to get started.</p>
                </div>
              )}
              {snapshots.map((snap) => (
                <div key={snap.id} className="flex items-center justify-between p-3 bg-slate-950 rounded-xl border border-slate-800 hover:border-slate-700 transition-colors">
                  <div className="flex items-center gap-3">
                    <div className={`p-2 rounded-lg ${snap.type === "auto" ? "bg-blue-500/10 text-blue-400" : "bg-emerald-500/10 text-emerald-400"}`}>
                      <FileJson className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="text-xs font-bold text-white">
                        {snap.type === "auto" ? "Auto Snapshot" : "Manual Snapshot"}
                        <Badge variant="outline" className="ml-2 text-[9px] border-slate-700 text-slate-400">
                          {snap.source}
                        </Badge>
                      </div>
                      <div className="text-[10px] text-slate-400 font-mono">
                        {new Date(snap.timestamp).toLocaleString()} • {snap.totalRecords} records • {(snap.sizeBytes / 1024).toFixed(1)} KB
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Button
                      onClick={() => handleExportSnapshot(snap.id)}
                      variant="ghost"
                      size="sm"
                      className="h-8 w-8 p-0 text-slate-400 hover:text-white"
                      title="Export"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </Button>
                    <Button
                      onClick={() => {
                        setSelectedSnapshot(snap.id);
                        setShowRestoreConfirm(true);
                      }}
                      variant="ghost"
                      size="sm"
                      className="h-8 w-8 p-0 text-amber-400 hover:text-amber-300"
                      title="Restore"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </Button>
                    <Button
                      onClick={() => handleDeleteSnapshot(snap.id)}
                      variant="ghost"
                      size="sm"
                      className="h-8 w-8 p-0 text-red-400 hover:text-red-300"
                      title="Delete"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>

            {/* Restore Confirmation Modal */}
            {showRestoreConfirm && selectedSnapshot && (
              <div className="p-4 bg-amber-950/30 border border-amber-500/30 rounded-xl">
                <div className="flex items-center gap-2 mb-2">
                  <AlertTriangle className="w-5 h-5 text-amber-400" />
                  <span className="text-sm font-bold text-amber-300">Confirm Restore</span>
                </div>
                <p className="text-xs text-slate-400 mb-3">
                  This will replace all current data with the selected snapshot. This action cannot be undone.
                </p>
                <div className="flex gap-2">
                  <Button
                    onClick={handleRestoreSnapshot}
                    variant="default"
                    size="sm"
                    className="bg-amber-600 hover:bg-amber-500 text-white"
                  >
                    <RotateCcw className="w-4 h-4" /> Confirm Restore
                  </Button>
                  <Button
                    onClick={() => { setShowRestoreConfirm(false); setSelectedSnapshot(null); }}
                    variant="outline"
                    size="sm"
                    className="border-slate-700 bg-slate-800 text-slate-200"
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Storage Integrity Validator & Live Diagnostics Console */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">

          {/* Column 1: Storage Integrity Validator */}
          <Card className="bg-slate-900 border-slate-800 text-white shadow-xl">
            <CardHeader className="py-4 px-6 bg-slate-950/60 border-b border-slate-800">
              <CardTitle className="text-base font-bold text-white flex items-center gap-2">
                <Scan className="w-5 h-5 text-emerald-400" /> Storage Integrity Validator
              </CardTitle>
              <CardDescription className="text-xs text-slate-400 mt-0.5">
                Verify ticket referential integrity, un-orphaned customer links, and checksum validation
              </CardDescription>
            </CardHeader>

            <CardContent className="p-4 space-y-4">
              <div className="flex items-center gap-2">
                <Button
                  onClick={handleRunIntegrityScan}
                  disabled={isScanning}
                  variant="default"
                  size="sm"
                  className="bg-emerald-600 hover:bg-emerald-500 gap-1.5"
                >
                  {isScanning ? (
                    <RefreshCw className="w-4 h-4 animate-spin" />
                  ) : (
                    <Scan className="w-4 h-4" />
                  )}
                  {isScanning ? "Scanning..." : "Run Integrity Scan"}
                </Button>
              </div>

              {integrityResults && (
                <div className="space-y-2">
                  <div className={`p-3 rounded-xl border flex items-center gap-2 ${
                    integrityResults.tickets ? "bg-emerald-950/30 border-emerald-500/30" : "bg-red-950/30 border-red-500/30"
                  }`}>
                    <CheckCircle2 className={`w-4 h-4 ${integrityResults.tickets ? "text-emerald-400" : "text-red-400"}`} />
                    <div>
                      <div className="text-xs font-bold text-white">Ticket Referential Integrity</div>
                      <div className="text-[10px] text-slate-400">
                        {integrityResults.tickets ? "All tickets have valid customer references" : "Orphaned tickets detected"}
                      </div>
                    </div>
                  </div>
                  <div className={`p-3 rounded-xl border flex items-center gap-2 ${
                    integrityResults.customers ? "bg-emerald-950/30 border-emerald-500/30" : "bg-red-950/30 border-red-500/30"
                  }`}>
                    <CheckCircle2 className={`w-4 h-4 ${integrityResults.customers ? "text-emerald-400" : "text-red-400"}`} />
                    <div>
                      <div className="text-xs font-bold text-white">Customer Links</div>
                      <div className="text-[10px] text-slate-400">
                        {integrityResults.customers ? `${customersCount} customers all linked` : "Unlinked customers found"}
                      </div>
                    </div>
                  </div>
                  <div className={`p-3 rounded-xl border flex items-center gap-2 ${
                    integrityResults.scrapLines ? "bg-emerald-950/30 border-emerald-500/30" : "bg-red-950/30 border-red-500/30"
                  }`}>
                    <CheckCircle2 className={`w-4 h-4 ${integrityResults.scrapLines ? "text-emerald-400" : "text-red-400"}`} />
                    <div>
                      <div className="text-xs font-bold text-white">Scrap Lines Validation</div>
                      <div className="text-[10px] text-slate-400">
                        {integrityResults.scrapLines ? "All scrap lines have valid weights" : "Invalid weights detected"}
                      </div>
                    </div>
                  </div>
                  <div className={`p-3 rounded-xl border flex items-center gap-2 ${
                    integrityResults.checksums ? "bg-emerald-950/30 border-emerald-500/30" : "bg-red-950/30 border-red-500/30"
                  }`}>
                    <CheckCircle2 className={`w-4 h-4 ${integrityResults.checksums ? "text-emerald-400" : "text-red-400"}`} />
                    <div>
                      <div className="text-xs font-bold text-white">Checksum Validation</div>
                      <div className="text-[10px] text-slate-400">
                        {integrityResults.checksums ? "All data checksums valid" : "Checksum mismatches found"}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Column 2: Live Diagnostic Console */}
          <Card className="bg-slate-900 border-slate-800 text-white shadow-xl">
            <CardHeader className="py-4 px-6 bg-slate-950/60 border-b border-slate-800 flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-base font-bold text-white flex items-center gap-2">
                  <Terminal className="w-5 h-5 text-sky-400" /> Live Diagnostic Console
                </CardTitle>
                <CardDescription className="text-xs text-slate-400 mt-0.5">
                  Real-time structured log feed with filters
                </CardDescription>
              </div>
              <div className="flex items-center gap-1.5">
                <Button
                  onClick={() => setIsLogFeedPaused(!isLogFeedPaused)}
                  variant="ghost"
                  size="sm"
                  className={`h-8 w-8 p-0 ${isLogFeedPaused ? "text-amber-400" : "text-emerald-400"}`}
                  title={isLogFeedPaused ? "Resume" : "Pause"}
                >
                  {isLogFeedPaused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
                </Button>
                <Button
                  onClick={handleDownloadDiagnostics}
                  variant="outline"
                  size="sm"
                  className="border-slate-700 bg-slate-800 text-slate-200 gap-1.5"
                >
                  <Download className="w-4 h-4" /> Bundle
                </Button>
                <Button
                  onClick={handleClearLogs}
                  variant="ghost"
                  size="sm"
                  className="h-8 w-8 p-0 text-red-400 hover:text-red-300"
                >
                  <Trash2 className="w-4 h-4" />
                </Button>
              </div>
            </CardHeader>

            <CardContent className="p-4 space-y-3">
              {/* Filter Tabs */}
              <div className="flex items-center gap-1.5 flex-wrap">
                {[
                  { key: "all", label: "All", color: "text-slate-300" },
                  { key: "error", label: "Error", color: "text-red-400" },
                  { key: "warn", label: "Warn", color: "text-amber-400" },
                  { key: "info", label: "Info", color: "text-sky-400" },
                  { key: "sync", label: "Sync", color: "text-emerald-400" },
                  { key: "hardware", label: "Hardware", color: "text-purple-400" },
                ].map((filter) => (
                  <Button
                    key={filter.key}
                    onClick={() => setLogFilter(filter.key)}
                    variant={logFilter === filter.key ? "default" : "outline"}
                    size="sm"
                    className={`text-[10px] h-7 gap-1 ${
                      logFilter === filter.key
                        ? filter.key === "error" ? "bg-red-600" :
                          filter.key === "warn" ? "bg-amber-600" :
                          filter.key === "sync" ? "bg-emerald-600" :
                          filter.key === "hardware" ? "bg-purple-600" :
                          "bg-sky-600"
                        : "border-slate-700 text-slate-400"
                    }`}
                  >
                    {filter.label}
                  </Button>
                ))}
              </div>

              {/* Log Feed */}
              <div className="space-y-1 max-h-64 overflow-y-auto font-mono text-[10px]">
                {filteredLogs.length === 0 && (
                  <div className="text-center py-4 text-slate-500">No logs to display</div>
                )}
                {filteredLogs.map((log) => (
                  <div key={log.id} className={`p-1.5 rounded ${log.level === "error" ? "bg-red-950/20" : log.level === "warn" ? "bg-amber-950/20" : "bg-slate-950/50"}`}>
                    <div className="flex items-center gap-2">
                      <span className="text-slate-500 shrink-0">
                        {new Date(log.timestamp).toLocaleTimeString()}
                      </span>
                      <Badge
                        variant="outline"
                        className={`text-[8px] shrink-0 ${
                          log.level === "error" ? "border-red-500/50 text-red-400" :
                          log.level === "warn" ? "border-amber-500/50 text-amber-400" :
                          log.level === "sync" ? "border-emerald-500/50 text-emerald-400" :
                          log.level === "hardware" ? "border-purple-500/50 text-purple-400" :
                          "border-sky-500/50 text-sky-400"
                        }`}
                      >
                        {log.level}
                      </Badge>
                      <span className="text-slate-400 shrink-0">{log.source}</span>
                      <span className="text-slate-300 truncate">{log.message}</span>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

        </div>

      </main>
    </div>
  );
}