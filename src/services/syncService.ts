import { apiRequest } from "./apiClient";
import { sharedStorage } from "./sharedStorage";
import { storageService } from "./storageService";
import { toast } from "sonner";
import { diagnosticLogger } from "./diagnosticLogger";
import { isWorkstationIdle, subscribeWorkstationIdle } from "./workstationIdle";
import { offlineQueue } from "./offlineQueue";
import { preserveServerFinancialFields } from "./financialSync";
import { METAL_PRICE_LAYOUT_KEY } from "@/utils/metalPriceLayout";
import { journalEpoch, mergeScaleEvents, SCALE_EVENTS_KEY, SCALE_JOURNAL_EPOCH_KEY } from "@/utils/scaleJournal";
import { overlaySyncedYardBin } from "@/utils/yardBinWeight";

const SHARED_KEYS = [
  "mahaffeys_metals",
  METAL_PRICE_LAYOUT_KEY,
  "mahaffeys_car_rates",
  "mahaffeys_customers",
  "mahaffeys_tickets",
  "mahaffeys_settings",
  "mahaffeys_nmvtis_logs",
  "mahaffeys_cat_codes",
  "mahaffeys_container_drops",
  "mahaffeys_cash_drawer",
  "mahaffeys_yard_bays",
  "mahaffeys_yard_layout",
  "mahaffeys_pull_parts",
  "mahaffeys_pull_yard_vehicles",
  "mahaffeys_removed_inventory_vehicles",
  "mahaffeys_core_returns",
  "mahaffeys_admission_passes",
  "mahaffeys_ip_cameras",
  "mahaffeys_shipments",
  "mahaffeys_mills",
  "mahaffeys_timeclock",
  "mahaffeys_checklists",
  "mahaffeys_tasks",
  "mahaffeys_equipment",
  "mahaffeys_maintenance_logs",
  "mahaffeys_rate_history",
  "mahaffeys_tools",
  "mahaffeys_tool_checkouts",
  "mahaffeys_operations_goals",
  "mahaffeys_operations_alert_rules",
  "mahaffeys_operations_alerts",
  "mahaffeys_operations_summaries",
  "mahaffeys_scale_events",
  "mahaffeys_scale_journal_epoch",
] as const;

const POLL_INTERVAL_MS = 1_000;
const BACKGROUND_POLL_INTERVAL_MS = 5_000;
const SLOW_POLL_INTERVAL_MS = 30_000;
const HEARTBEAT_INTERVAL_MS = 30_000;
const MERGE_KEYS = new Set(["mahaffeys_tickets", "mahaffeys_pull_yard_vehicles", "mahaffeys_yard_layout", "mahaffeys_tools", "mahaffeys_tool_checkouts"]);

interface SinceEntry {
  key: string;
  value?: unknown;
  changesOnly?: boolean;
  updatedAt: string;
  updatedBy: string | null;
}

interface TicketChangeRow {
  id: string;
  document: unknown;
  removed: boolean;
  updatedAt: string;
}

interface SinceResponse {
  entries: SinceEntry[];
  serverTime: string;
  count: number;
}

type SyncStatus = "idle" | "polling" | "error";
type SyncListener = (status: SyncStatus, lastSyncedAt: number) => void;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

// Workstation state machine: a record that advanced further on another device
// (e.g. a ticket COMPLETED there) must win over this browser's stale copy.
const STATUS_RANK: Record<string, number> = { DRAFT: 0, PENDING: 1, COMPLETED: 2, VOIDED: 2 };
const GROWING_ARRAY_FIELDS = ["scrapLines", "weightTransactions"];
const PENDING_WEIGH_FIELDS = ["scaleGrossInWeight", "scaleGrossInAt", "scaleTareOutWeight", "scaleTareOutAt"];

function mergeRecord(local: Record<string, unknown>, remote: Record<string, unknown>) {
  if (remote.buying) return Number((local.buying as {revision?:number})?.revision ?? 0)>Number((remote.buying as {revision?:number}).revision ?? 0)?local:remote;
  if (local.buying) return local;
  const localUpdatedAt = Date.parse(String(local.updatedAt ?? "")) || 0;
  const remoteUpdatedAt = Date.parse(String(remote.updatedAt ?? "")) || 0;
  if (localUpdatedAt || remoteUpdatedAt) {
    return remoteUpdatedAt > localUpdatedAt ? { ...local, ...remote } : { ...remote, ...local };
  }
  const localRank = STATUS_RANK[String(local.status ?? "")] ?? 0;
  const remoteRank = STATUS_RANK[String(remote.status ?? "")] ?? 0;
  const remoteWins = remoteRank > localRank;
  const merged: Record<string, unknown> = remoteWins ? { ...local, ...remote } : { ...remote, ...local };
  for (const field of ["carRecord", "complianceCaptures"]) {
    if (isRecord(remote[field]) && isRecord(local[field])) {
      merged[field] = { ...remote[field], ...local[field] };
    }
  }
  // Monotonic fields: keep whichever copy knows more, even at equal status,
  // so loads weighed on another workstation are never dropped.
  for (const field of GROWING_ARRAY_FIELDS) {
    if (Array.isArray(remote[field]) && Array.isArray(local[field]) && remote[field].length > local[field].length) {
      merged[field] = remote[field];
    }
  }
  for (const field of PENDING_WEIGH_FIELDS) {
    if (remote[field] != null && local[field] == null) merged[field] = remote[field];
  }
  return merged;
}

function mergeArrays(localValue: unknown, remoteValue: unknown): unknown {
  if (!Array.isArray(localValue) || !Array.isArray(remoteValue)) return remoteValue;
  const remoteRecords = remoteValue.filter((item): item is Record<string, unknown> => isRecord(item) && "id" in item);
  const remoteById = new Map(remoteRecords.map((item) => [String(item.id), item]));
  const localRecords = localValue.filter((item): item is Record<string, unknown> => isRecord(item) && "id" in item);
  const localIds = new Set(localRecords.map((item) => String(item.id)));
  const mergedLocal = localRecords.map((item) => {
    const remoteRecord = remoteById.get(String(item.id));
    if (!remoteRecord) return item;
    return overlaySyncedYardBin(item, remoteRecord, preserveServerFinancialFields(mergeRecord(item, remoteRecord), remoteRecord));
  });
  return [...mergedLocal, ...remoteRecords.filter((item) => !localIds.has(String(item.id)))];
}

function readLocalValue(key: string): unknown {
  const raw = localStorage.getItem(key);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch (error) {
    diagnosticLogger.warn("SyncService", `Discarding corrupt local state for ${key}`, {
      error: error instanceof Error ? error.message : String(error),
    });
    localStorage.removeItem(key);
    return null;
  }
}

class SyncService {
  private lastSyncedAt = 0;
  private lastTicketSyncAt = 0;
  private status: SyncStatus = "idle";
  private listeners = new Set<SyncListener>();
  private pollTimer: ReturnType<typeof setTimeout> | null = null;
  private heartbeatTimer: ReturnType<typeof setTimeout> | null = null;
  private intervalMs = POLL_INTERVAL_MS;
  private livePace = false;
  private inFlight = false;
  private pollPromise: Promise<void> | null = null;
  private lastError: string | null = null;
  private docVisible = typeof document === "undefined" || document.visibilityState !== "hidden";
  private errorCount = 0;
  private lastNotifiedError = 0;
  private booted = false;
  private isOnline = typeof navigator !== "undefined" ? navigator.onLine : true;
  private serverTimeOffset = 0;

  constructor() {
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", () => {
        this.docVisible = document.visibilityState !== "hidden";
        this.intervalMs = this.currentInterval();
        if (this.booted) this.scheduleNextPoll(0);
      });
    }

    // Network event listeners
    if (typeof window !== "undefined") {
      window.addEventListener("online", () => this.handleOnline());
      window.addEventListener("offline", () => this.handleOffline());
      subscribeWorkstationIdle(() => {
        this.intervalMs = this.currentInterval();
        if (this.booted) this.scheduleNextPoll(0);
      });
    }
  }

  private handleOnline(): void {
    this.isOnline = true;
    diagnosticLogger.sync("SyncService", "Network restored - resuming sync");
    toast.success("Back online - syncing queued changes");
    this.errorCount = 0;
    this.intervalMs = this.currentInterval();
    this.scheduleNextPoll(0);
    this.startHeartbeat();
  }

  private currentInterval(): number {
    if (!this.docVisible) return SLOW_POLL_INTERVAL_MS;
    if (this.livePace && !isWorkstationIdle()) return POLL_INTERVAL_MS;
    return BACKGROUND_POLL_INTERVAL_MS;
  }

  setLivePace(live: boolean): void {
    this.livePace = live;
    this.intervalMs = this.currentInterval();
    if (this.booted) this.scheduleNextPoll(0);
  }

  private handleOffline(): void {
    this.isOnline = false;
    diagnosticLogger.sync("SyncService", "Network lost - entering offline mode");
    toast.error("Network disconnected - changes queued locally");
    this.stopHeartbeat();
  }

  private startHeartbeat(): void {
    this.stopHeartbeat();
    this.heartbeatTimer = setInterval(() => void this.heartbeat(), HEARTBEAT_INTERVAL_MS);
  }

  private stopHeartbeat(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  private async heartbeat(): Promise<void> {
    if (!this.isOnline || this.inFlight) return;
    try {
      const response = await apiRequest<{ serverTime: string }>("/api/health");
      this.serverTimeOffset = Date.parse(response.serverTime) - Date.now();
      diagnosticLogger.debug("SyncService", "Heartbeat OK", { serverTimeOffset: this.serverTimeOffset });
    } catch (error) {
      diagnosticLogger.warn("SyncService", "Heartbeat failed", { error: error instanceof Error ? error.message : String(error) });
    }
  }

  start() {
    this.booted = true;
    this.startHeartbeat();
    void this.poll();
  }

  stop() {
    this.booted = false;
    this.stopHeartbeat();
    if (this.pollTimer) {
      clearTimeout(this.pollTimer);
      this.pollTimer = null;
    }
  }

  subscribe(listener: SyncListener): () => void {
    this.listeners.add(listener);
    listener(this.status, this.lastSyncedAt);
    return () => {
      this.listeners.delete(listener);
    };
  }

  getStatus() {
    return { status: this.status, lastSyncedAt: this.lastSyncedAt, isOnline: this.isOnline, serverTimeOffset: this.serverTimeOffset, lastError: this.lastError };
  }

  noteHydrated(serverTime?: string | null) {
    const parsed = serverTime ? Date.parse(serverTime) : Number.NaN;
    this.lastSyncedAt = Number.isFinite(parsed) ? parsed : Date.now();
    this.lastTicketSyncAt = this.lastSyncedAt;
    this.lastError = null;
    this.errorCount = 0;
  }

  async syncNow(): Promise<void> {
    if (!this.isOnline) throw new Error("You are offline. Reconnect before syncing.");
    // Finish any active poll, then make a fresh request after manual recovery.
    if (this.pollPromise) await this.pollPromise;
    await this.poll();
    if (this.lastError) throw new Error(this.lastError);
  }

  private notify() {
    const snapshot = { status: this.status, lastSyncedAt: this.lastSyncedAt };
    this.listeners.forEach((listener) => listener(snapshot.status, snapshot.lastSyncedAt));
  }

  private setStatus(status: SyncStatus) {
    this.status = status;
    this.notify();
  }

  private scheduleNextPoll(delay: number = this.intervalMs) {
    if (!this.booted) return;
    if (this.pollTimer) clearTimeout(this.pollTimer);
    this.pollTimer = setTimeout(() => void this.poll(), delay);
  }

  private poll(): Promise<void> {
    if (!this.pollPromise) {
      this.pollPromise = this.performPoll().finally(() => { this.pollPromise = null; });
    }
    return this.pollPromise;
  }

  private async pullTicketChanges(): Promise<boolean> {
    let since = new Date(Math.max(0, this.lastTicketSyncAt - 1500)).toISOString();
    let after = "";
    let changed = false;
    for (let pageNumber = 0; pageNumber < 50; pageNumber += 1) {
      const page = await apiRequest<{ changes: TicketChangeRow[]; serverTime: string }>(
        `/api/state/ticket-changes?since=${encodeURIComponent(since)}&after=${encodeURIComponent(after)}`,
      );
      if (!Array.isArray(page.changes) || page.changes.length === 0) {
        const parsed = Date.parse(page.serverTime);
        if (Number.isFinite(parsed)) this.lastTicketSyncAt = parsed;
        break;
      }
      const local = readLocalValue("mahaffeys_tickets");
      const next = (Array.isArray(local) ? local : []).filter((item): item is Record<string, unknown> => isRecord(item) && "id" in item);
      let pageChanged = false;
      for (const change of page.changes) {
        const index = next.findIndex((item) => String(item.id) === change.id);
        if (change.removed) {
          if (index >= 0) {
            next.splice(index, 1);
            pageChanged = true;
          }
          continue;
        }
        if (!isRecord(change.document) || !("id" in change.document)) continue;
        const remote = change.document;
        const merged = index === -1 ? remote : preserveServerFinancialFields(mergeRecord(next[index], remote), remote);
        if (index === -1 || JSON.stringify(next[index]) !== JSON.stringify(merged)) pageChanged = true;
        if (index === -1) next.push(merged as Record<string, unknown>);
        else next[index] = merged as Record<string, unknown>;
      }
      if (pageChanged) {
        changed = true;
        sharedStorage.applyServerValue("mahaffeys_tickets", next);
        storageService.refreshCacheFromStorage("mahaffeys_tickets", next);
      }
      const last = page.changes[page.changes.length - 1];
      since = last.updatedAt;
      after = last.id;
      if (page.changes.length < 100) {
        const parsed = Date.parse(page.serverTime);
        if (Number.isFinite(parsed)) this.lastTicketSyncAt = parsed;
        break;
      }
    }
    return changed;
  }

  private async performPoll() {
    if (this.inFlight) {
      this.scheduleNextPoll();
      return;
    }
    if (!this.isOnline) {
      this.scheduleNextPoll();
      return;
    }
    this.inFlight = true;
    this.setStatus("polling");

    try {
      const params = new URLSearchParams();
      if (this.lastSyncedAt > 0) {
        params.set("since", new Date(this.lastSyncedAt - 1500).toISOString());
      }
      params.set("limit", "2000");
      const response = await apiRequest<SinceResponse>(`/api/state/since?${params.toString()}`);
      if (!response || typeof response.serverTime !== "string" || !Array.isArray(response.entries)) {
        throw new Error("Live sync response was incomplete");
      }
      let applied = 0;
      for (const entry of response.entries) {
        if (!(SHARED_KEYS as readonly string[]).includes(entry.key)) continue;
        if (entry.changesOnly) {
          if (await this.pullTicketChanges()) {
            applied += 1;
            window.dispatchEvent(new CustomEvent("mahaffeys:remote-sync", { detail: { key: entry.key } }));
          }
          continue;
        }
        const localValue = readLocalValue(entry.key);
        const remoteEpoch = response.entries.find((item) => item.key === SCALE_JOURNAL_EPOCH_KEY)?.value;
        const merged = entry.key === SCALE_EVENTS_KEY
          ? mergeScaleEvents(localValue, entry.value, journalEpoch(readLocalValue(SCALE_JOURNAL_EPOCH_KEY), remoteEpoch))
          : MERGE_KEYS.has(entry.key) && localValue
          ? mergeArrays(localValue, entry.value)
          : entry.value;
        // The same login can be active on multiple devices. Skip unchanged
        // values, not the author's user ID, including overlapping poll results.
        if (JSON.stringify(localValue) === JSON.stringify(merged)) continue;
        sharedStorage.applyServerValue(entry.key, merged);
        applied += 1;
        // Keep the full server value in memory even if the local cache is full.
        storageService.refreshCacheFromStorage(entry.key, merged);
        window.dispatchEvent(new CustomEvent("mahaffeys:remote-sync", { detail: { key: entry.key } }));
      }
      this.lastSyncedAt = Date.parse(response.serverTime) || Date.now();
      this.errorCount = 0;
      this.lastError = null;
      this.intervalMs = this.currentInterval();
      this.setStatus("idle");
      if (applied > 0) {
        // Throttle success toasts so a busy shared database doesn't spam users.
        toast.info(`${applied} record${applied === 1 ? "" : "s"} synced from other workstations`, { duration: 2500 });
      }
    } catch (error) {
      this.errorCount += 1;
      this.lastError = error instanceof Error ? error.message : "Background sync failed.";
      this.setStatus("error");
      // Exponential backoff on consecutive failures (capped at 60s).
      this.intervalMs = Math.min(this.intervalMs * 2, 60_000);
      const now = Date.now();
      if (now - this.lastNotifiedError > 30_000) {
        this.lastNotifiedError = now;
        diagnosticLogger.warn("SyncService", "Background sync poll failed", { error: error instanceof Error ? error.message : String(error) });
      }
    } finally {
      this.inFlight = false;
      this.scheduleNextPoll();
    }
  }
}

export const syncService = new SyncService();