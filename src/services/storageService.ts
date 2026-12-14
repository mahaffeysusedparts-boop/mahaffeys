import { sharedStorage } from "./sharedStorage";
import { COMMON_CAT_CODES } from "@/data/catConverterCodes";
import type {
  MetalGrade,
  AutoSalvageCategoryRate,
  CatalyticConverterCode,
  PullPartItem,
  PullYardVehicle,
  CoreReturnLog,
  AdmissionPass,
  ContainerDrop,
  CashDrawerLog,
  YardBayLocation,
  Customer,
  ComplianceCaptures,
  Ticket,
  CarIntakeRecord,
  NMVTISReportLog,
  YardSettings,
  IpCamera,
  OutboundShipment,
  MillShipper,
  TimeClockEntry,
  ChecklistRun,
  YardTask,
  EquipmentItem,
  MaintenanceLogEntry,
  ToolItem,
  ToolCheckout,
  MetalPriceLayout,
  MetalRateChangeLog,
  ScaleWeightEvent,
  YardMapItem,
} from "@/types/scrap";
import { METAL_PRICE_LAYOUT_KEY, readMetalPriceLayout } from "@/utils/metalPriceLayout";
import { DEFAULT_YARD_NAME } from "@/utils/staffLinks";
import type {
  ReconciliationEntry,
  OperationalHiccup,
  HiccupRule,
  HiccupSummary,
} from "@/types/operations";
import type {
  AlertRule,
  OperationsAlert,
  ShiftGoals,
  DailyManagerSummary,
} from "@/types/operations";

// ---------------------------------------------------------------------------
// Per-key in-memory cache + subscriber pub/sub
// ---------------------------------------------------------------------------
// Rationale: Every component that calls getTickets() was re-parsing the JSON
// blob on every render (30+ times/sec on a busy dashboard). Instead we parse
// once, cache the result, and only re-parse when sharedStorage writes.
// Subscribers are notified so React components re-render automatically.

type Subscribers = Map<string, Set<() => void>>;

const cache = new Map<string, unknown>();
const subscribers = new Map<string, Set<() => void>>();

function readCached<T>(key: string, fallback: T): T {
  if (cache.has(key)) return cache.get(key) as T;
  const raw = sharedStorage.getItem(key);
  if (raw !== null) {
    try { cache.set(key, JSON.parse(raw)); } catch { /* ignore corrupt JSON */ }
  }
  return cache.get(key) as T ?? fallback;
}

const selfWrites = new Set<string>();

function writeCached<T>(key: string, value: T): void {
  cache.set(key, value);
  selfWrites.add(key);
  try {
    sharedStorage.setItem(key, JSON.stringify(value));
  } finally {
    selfWrites.delete(key);
  }
  subscribers.get(key)?.forEach((fn) => fn());
}

// External writes (login hydrate, background workstation sync) update
// localStorage directly — drop stale in-memory snapshots for those keys so
// the next read picks up the fresh data.
sharedStorage.subscribeKey((key: string) => {
  if (!selfWrites.has(key)) cache.delete(key);
});

function patchCached<T>(key: string, value: T): void {
  writeCached(key, value);
}

function subscribe(key: string, fn: () => void): () => void {
  if (!subscribers.has(key)) subscribers.set(key, new Set());
  subscribers.get(key)!.add(fn);
  // Also subscribe to remote sync events so cross-workstation changes trigger re-render.
  const handler = () => fn();
  window.addEventListener("mahaffeys:remote-sync", handler);
  return () => {
    subscribers.get(key)?.delete(fn);
    window.removeEventListener("mahaffeys:remote-sync", handler);
  };
}

// ---------------------------------------------------------------------------
// Convenience helpers
// ---------------------------------------------------------------------------
function upsertItem<T extends { id: string }>(key: string, item: T, existing?: T[]): T[] {
  const list = existing ?? readCached<T[]>(key, []);
  const idx = list.findIndex((i) => i.id === item.id);
  if (idx >= 0) { list[idx] = item; return [...list]; }
  return [...list, item];
}

function removeItem<T extends { id: string }>(key: string, id: string, existing?: T[]): T[] {
  const list = existing ?? readCached<T[]>(key, []);
  return list.filter((i) => i.id !== id);
}

// Drop keys from storage + cache so the next read falls back to defaults,
// then notify subscribers so mounted components re-render.
function clearKeys(keys: string[]): void {
  keys.forEach((key) => {
    cache.delete(key);
    sharedStorage.removeItem(key);
    subscribers.get(key)?.forEach((fn) => fn());
  });
}

// ---------------------------------------------------------------------------
// Default values
// ---------------------------------------------------------------------------
const MAX_SCALE_EVENTS = 500;

const DEFAULT_SETTINGS: YardSettings = {
  yardName: DEFAULT_YARD_NAME,
  address: "",
  cityStateZip: "",
  phone: "",
  email: "",
  licenseNumber: "",
  receiptHeader: "Thank you for recycling with us.",
  receiptFooter: "All transactions are final.",
  defaultWeightUnit: "LBS",
  serialBaudRate: 9600,
  webSocketUrl: "",
  operatorName: "Operator",
  admissionFeeUsd: 0,
  cashDrawerFloatLimit: 0,
  scales: [],
  currentScaleId: null,
};

const DEFAULT_GOALS: ShiftGoals = {
  id: "default",
  name: "Default Shift",
  ticketTarget: 20,
  inboundLbsTarget: 10000,
  vehicleTarget: 5,
  averageTurnaroundMinutesTarget: 15,
  grossMarginTarget: 500,
  updatedAt: new Date().toISOString(),
};

const DEFAULT_ALERT_RULES: AlertRule[] = [
  { id: "r1", key: "QUEUE_BACKLOG", enabled: true, threshold: 8, escalationMinutes: 30 },
  { id: "r2", key: "TICKET_AGE", enabled: true, threshold: 45, escalationMinutes: 60 },
  { id: "r3", key: "VEHICLE_AGE", enabled: true, threshold: 4320, escalationMinutes: 1440 },
  { id: "r4", key: "BAY_CAPACITY", enabled: true, threshold: 85, escalationMinutes: 120 },
  { id: "r5", key: "COMPLIANCE_GAP", enabled: true, threshold: 1, escalationMinutes: 60 },
  { id: "r6", key: "SHIPMENT_EXCEPTION", enabled: true, threshold: 1, escalationMinutes: 30 },
  { id: "r7", key: "MARGIN_LOW", enabled: true, threshold: 0, escalationMinutes: 120 },
  { id: "r8", key: "EQUIPMENT_SERVICE_DUE", enabled: true, threshold: 7, escalationMinutes: 120 },
  { id: "r9", key: "TOOL_CHECKOUT_OVERDUE", enabled: true, threshold: 1, escalationMinutes: 60 },
];

const DEFAULT_HICCUP_RULES: HiccupRule[] = [
  { id: "h1", category: "PAYOUT_DISCREPANCY", enabled: true, severityThreshold: "MEDIUM", escalationMinutes: 60 },
  { id: "h2", category: "CASH_DRAWER_MISMATCH", enabled: true, severityThreshold: "HIGH", escalationMinutes: 30 },
  { id: "h3", category: "WEIGHT_DISCREPANCY", enabled: true, severityThreshold: "MEDIUM", escalationMinutes: 45 },
  { id: "h4", category: "SETTLEMENT_VARIANCE", enabled: true, severityThreshold: "HIGH", escalationMinutes: 30 },
  { id: "h5", category: "COMPLIANCE_GAP", enabled: true, severityThreshold: "MEDIUM", escalationMinutes: 60 },
  { id: "h6", category: "EQUIPMENT_ISSUE", enabled: true, severityThreshold: "LOW", escalationMinutes: 120 },
  { id: "h7", category: "TOOL_OVERDUE", enabled: true, severityThreshold: "LOW", escalationMinutes: 60 },
  { id: "h8", category: "PROCESSING_DELAY", enabled: true, severityThreshold: "MEDIUM", escalationMinutes: 90 },
];

const DEFAULT_HICCUPS: HiccupSummary = {
  id: "default",
  date: new Date().toISOString().slice(0, 10),
  generatedAt: new Date().toISOString(),
  totalOpen: 0,
  totalResolved: 0,
  totalEscalated: 0,
  criticalOpen: 0,
  byCategory: {
    PAYOUT_DISCREPANCY: 0,
    CASH_DRAWER_MISMATCH: 0,
    WEIGHT_DISCREPANCY: 0,
    SETTLEMENT_VARIANCE: 0,
    COMPLIANCE_GAP: 0,
    EQUIPMENT_ISSUE: 0,
    TOOL_OVERDUE: 0,
    PROCESSING_DELAY: 0,
  },
  narrative: "No operational hiccups detected.",
};

// ---------------------------------------------------------------------------
// The exported service
// ---------------------------------------------------------------------------
export const storageService = {
  // ── Metals / Pricing ──────────────────────────────────────────────────────
  getMetals: (): MetalGrade[] => readCached("mahaffeys_metals", []),
  saveMetals: (metals: MetalGrade[]) => patchCached("mahaffeys_metals", metals),

  /** Display order for the scrap price list. Null means "group by the current category order". */
  getMetalPriceLayout: (): MetalPriceLayout | null => readMetalPriceLayout(readCached(METAL_PRICE_LAYOUT_KEY, null)),
  saveMetalPriceLayout: (layout: MetalPriceLayout) => {
    const clean = readMetalPriceLayout(layout);
    if (clean) patchCached(METAL_PRICE_LAYOUT_KEY, clean);
  },

  getCarRates: (): AutoSalvageCategoryRate[] => readCached("mahaffeys_car_rates", []),
  saveCarRates: (rates: AutoSalvageCategoryRate[]) => patchCached("mahaffeys_car_rates", rates),

  getCatCodes: (): CatalyticConverterCode[] => {
    const stored = readCached<CatalyticConverterCode[]>("mahaffeys_cat_codes", []);
    // Empty registry (first run or after a pricing reset) auto-loads the
    // common industry codes so the serial lookup is usable out of the box.
    if (stored.length > 0) return stored;
    const seeded = COMMON_CAT_CODES.map((entry) => ({ ...entry }));
    patchCached("mahaffeys_cat_codes", seeded);
    return seeded;
  },
  saveCatCodes: (codes: CatalyticConverterCode[]) => patchCached("mahaffeys_cat_codes", codes),

  /**
   * Merges any common industry codes missing from the current registry
   * (matched on the stamped code) and returns how many were added.
   */
  mergeCommonCatCodes: (): number => {
    const existing = storageService.getCatCodes();
    const existingCodes = new Set(existing.map((c) => c.code.toUpperCase().trim()));
    const missing = COMMON_CAT_CODES
      .filter((c) => !existingCodes.has(c.code.toUpperCase().trim()))
      .map((c) => ({ ...c }));
    if (missing.length > 0) {
      patchCached("mahaffeys_cat_codes", [...missing, ...existing]);
    }
    return missing.length;
  },

  /** Clears the pricing catalog back to seed defaults (metals, car rates, cat codes). */
  resetPricingToDefaults: (): void => {
    clearKeys(["mahaffeys_metals", METAL_PRICE_LAYOUT_KEY, "mahaffeys_car_rates", "mahaffeys_cat_codes"]);
  },

  // ── Customers ─────────────────────────────────────────────────────────────
  getCustomers: (): Customer[] => readCached("mahaffeys_customers", []),
  saveCustomer: (customer: Customer) => {
    const existing = storageService.getCustomers();
    patchCached("mahaffeys_customers", upsertItem("mahaffeys_customers", customer, existing));
  },
  removeCustomer: (id: string) => {
    patchCached("mahaffeys_customers", removeItem("mahaffeys_customers", id, storageService.getCustomers()));
  },

  // ── Tickets ───────────────────────────────────────────────────────────────
  getTickets: (): Ticket[] => readCached("mahaffeys_tickets", []),
  saveTicket: (ticket: Ticket) => {
    const existing = storageService.getTickets();
    if (ticket.buying || existing.find((row) => row.id === ticket.id)?.buying) throw new Error('Use the canonical buying workflow for this ticket');
    patchCached("mahaffeys_tickets", upsertItem("mahaffeys_tickets", ticket, existing));
  },
  removeTicket: (id: string) => {
    if (storageService.getTickets().find((row) => row.id === id)?.buying) throw new Error('Canonical financial history cannot be deleted');
    patchCached("mahaffeys_tickets", removeItem("mahaffeys_tickets", id, storageService.getTickets()));
  },

  /**
   * Voids a transaction at any stage (pending, mid-weigh, or paid). The ticket
   * record is kept for audit — status flips to VOIDED with who/when/why, and
   * any weigh data stays on the ticket as an honest weight journal.
   */
  voidTicket: (id: string, meta: { by: string; reason: string }): Ticket | null => {
    const tickets = storageService.getTickets();
    const index = tickets.findIndex((t) => t.id === id);
    if (index === -1) return null;
    if (tickets[index].buying) throw new Error('Canonical tickets require acknowledged cancellation; paid evidence cannot be voided');
    const voided: Ticket = {
      ...tickets[index],
      status: "VOIDED",
      voidedAt: new Date().toISOString(),
      voidedBy: meta.by,
      voidReason: meta.reason,
    };
    tickets[index] = voided;
    patchCached("mahaffeys_tickets", tickets);
    return voided;
  },

  /**
   * Sequential scrap-only receipt numbers: 2026-30, 2026-31, 2026-32, ...
   * Only scrap metal tickets are counted, so numbering stays reserved for
   * scrap receipts regardless of what other intake types create.
   */
  generateScrapReceiptNumber: (): string => {
    const year = new Date().getFullYear();
    let maxSequence = 29; // sequence starts at 30
    storageService.getTickets().forEach((ticket) => {
      if (ticket.ticketType !== "SCRAP_METAL") return;
      const match = ticket.id.match(/^(\d{4})-(\d+)$/);
      if (match && match[1] === String(year)) {
        const sequence = parseInt(match[2], 10);
        if (Number.isFinite(sequence) && sequence > maxSequence) {
          maxSequence = sequence;
        }
      }
    });
    return `${year}-${maxSequence + 1}`;
  },

  /** Renames a ticket id after validating the new number is unique. */
  updateTicketId: (oldId: string, newId: string): { success: boolean; message?: string } => {
    const cleanNewId = newId.trim();
    if (!cleanNewId) {
      return { success: false, message: "Receipt / Ticket number cannot be empty" };
    }
    const tickets = storageService.getTickets();
    if (cleanNewId !== oldId && tickets.some((t) => t.id === cleanNewId)) {
      return { success: false, message: `Receipt number "${cleanNewId}" is already used by another ticket` };
    }
    const ticketIndex = tickets.findIndex((t) => t.id === oldId);
    if (ticketIndex === -1) {
      return { success: false, message: "Original ticket not found" };
    }
    tickets[ticketIndex] = { ...tickets[ticketIndex], id: cleanNewId };
    patchCached("mahaffeys_tickets", tickets);

    // Keep cash drawer ledger references pointing at the renamed ticket.
    const cashLogs = storageService.getCashDrawerLogs();
    let updatedCashLogs = false;
    cashLogs.forEach((log) => {
      if (log.ticketId === oldId) {
        log.ticketId = cleanNewId;
        log.notes = log.notes?.replace(oldId, cleanNewId);
        updatedCashLogs = true;
      }
    });
    if (updatedCashLogs) patchCached("mahaffeys_cash_drawer", cashLogs);

    return { success: true };
  },

  // ── Pull-Apart / Yard Vehicles ────────────────────────────────────────────
  getPullYardVehicles: (): PullYardVehicle[] => readCached("mahaffeys_pull_yard_vehicles", []),
  savePullYardVehicle: (vehicle: PullYardVehicle) => {
    const existing = storageService.getPullYardVehicles();
    patchCached("mahaffeys_pull_yard_vehicles", upsertItem("mahaffeys_pull_yard_vehicles", vehicle, existing));
  },
  removePullYardVehicle: (id: string) => {
    patchCached("mahaffeys_pull_yard_vehicles", removeItem("mahaffeys_pull_yard_vehicles", id, storageService.getPullYardVehicles()));
  },

  getPullParts: (): PullPartItem[] => readCached("mahaffeys_pull_parts", []),
  savePullPart: (part: PullPartItem) => {
    const existing = storageService.getPullParts();
    patchCached("mahaffeys_pull_parts", upsertItem("mahaffeys_pull_parts", part, existing));
  },

  getCoreReturns: (): CoreReturnLog[] => readCached("mahaffeys_core_returns", []),
  saveCoreReturn: (entry: CoreReturnLog) => {
    const existing = storageService.getCoreReturns();
    patchCached("mahaffeys_core_returns", upsertItem("mahaffeys_core_returns", entry, existing));
  },

  getAdmissionPasses: (): AdmissionPass[] => readCached("mahaffeys_admission_passes", []),
  saveAdmissionPass: (pass: AdmissionPass) => {
    const existing = storageService.getAdmissionPasses();
    patchCached("mahaffeys_admission_passes", upsertItem("mahaffeys_admission_passes", pass, existing));
  },

  // ── Containers / Yard Bays ────────────────────────────────────────────────
  getContainerDrops: (): ContainerDrop[] => readCached("mahaffeys_container_drops", []),
  saveContainerDrop: (drop: ContainerDrop) => {
    const existing = storageService.getContainerDrops();
    patchCached("mahaffeys_container_drops", upsertItem("mahaffeys_container_drops", drop, existing));
  },

  getYardBays: (): YardBayLocation[] => readCached("mahaffeys_yard_bays", []),
  saveYardBays: (bays: YardBayLocation[]) => patchCached("mahaffeys_yard_bays", bays),

  getYardLayout: (): YardMapItem[] => readCached("mahaffeys_yard_layout", []),
  saveYardLayout: (items: YardMapItem[]) => {
    const date = new Date().toISOString().slice(0, 10);
    const historyKey = `mahaffeys_yard_layout_history_${date}`;
    const dates = readCached<string[]>("mahaffeys_yard_layout_history_dates", []);
    if (!dates.includes(date)) {
      patchCached(historyKey, items.map((item) => ({ ...item })));
      patchCached("mahaffeys_yard_layout_history_dates", [...dates, date].sort());
    }
    patchCached("mahaffeys_yard_layout", items);
  },
  getYardLayoutSnapshotDates: (): string[] => readCached<string[]>("mahaffeys_yard_layout_history_dates", []),
  getYardLayoutSnapshot: (date: string): YardMapItem[] => readCached<YardMapItem[]>(`mahaffeys_yard_layout_history_${date}`, []),

  // ── Cash Drawer ────────────────────────────────────────────────────────────
  getCashDrawerLogs: (): CashDrawerLog[] => readCached("mahaffeys_cash_drawer", []),
  saveCashDrawerLog: (log: CashDrawerLog) => {
    const existing = storageService.getCashDrawerLogs();
    patchCached("mahaffeys_cash_drawer", upsertItem("mahaffeys_cash_drawer", log, existing));
  },

  /** Appends a ledger entry, deriving balanceAfter from the most recent log. */
  addCashDrawerEntry: (entry: Omit<CashDrawerLog, "id" | "timestamp" | "balanceAfter">): CashDrawerLog => {
    if (entry.type === 'PAYOUT_DISBURSEMENT' && storageService.getTickets().find((ticket) => ticket.id === entry.ticketId)?.buying) throw new Error('Canonical payments require the transactional buying payment action');
    const logs = storageService.getCashDrawerLogs();
    const latest = [...logs].sort((a, b) => b.timestamp.localeCompare(a.timestamp))[0];
    const currentBalance = latest ? latest.balanceAfter : 0;
    const log: CashDrawerLog = {
      id: `cd-${Date.now()}`,
      timestamp: new Date().toISOString(),
      balanceAfter: Math.round((currentBalance + entry.amount) * 100) / 100,
      ...entry,
    };
    storageService.saveCashDrawerLog(log);
    return log;
  },

  // ── NMVTIS / Compliance ───────────────────────────────────────────────────
  getNMVTISLogs: (): NMVTISReportLog[] => readCached("mahaffeys_nmvtis_logs", []),
  saveNMVTISLog: (log: NMVTISReportLog) => {
    const existing = storageService.getNMVTISLogs();
    patchCached("mahaffeys_nmvtis_logs", upsertItem("mahaffeys_nmvtis_logs", log, existing));
  },

  /** Stamps tickets (and their car records) as reported in an NMVTIS batch. */
  markTicketsAsNMVTISReported: (ticketIds: string[], batchId: string): void => {
    const now = new Date().toISOString();
    const reported = { nmvtisReported: true, nmvtisReportedAt: now, nmvtisBatchId: batchId };
    const tickets = storageService.getTickets().map((t) =>
      ticketIds.includes(t.id)
        ? {
            ...t,
            complianceCaptures: { ...t.complianceCaptures, ...reported },
            carRecord: t.carRecord
              ? { ...t.carRecord, complianceCaptures: { ...t.carRecord.complianceCaptures, ...reported } }
              : t.carRecord,
          }
        : t
    );
    patchCached("mahaffeys_tickets", tickets);
  },

  /** Records the operator who confirmed an NMVTIS batch was actually submitted. */
  markTicketsAsNMVTISConfirmed: (ticketIds: string[], confirmedBy: string, confirmedAt: string, note?: string): void => {
    const tickets = storageService.getTickets().map((t) =>
      ticketIds.includes(t.id)
        ? {
            ...t,
            complianceCaptures: { ...t.complianceCaptures, nmvtisSubmissionConfirmedAt: confirmedAt, nmvtisSubmissionConfirmedBy: confirmedBy, ...(note ? { nmvtisSubmissionNote: note } : {}) },
            carRecord: t.carRecord
              ? { ...t.carRecord, complianceCaptures: { ...t.carRecord.complianceCaptures, nmvtisSubmissionConfirmedAt: confirmedAt, nmvtisSubmissionConfirmedBy: confirmedBy, ...(note ? { nmvtisSubmissionNote: note } : {}) } }
              : t.carRecord,
          }
        : t
    );
    patchCached("mahaffeys_tickets", tickets);
  },

  getIpCameras: (): IpCamera[] => readCached("mahaffeys_ip_cameras", []),
  saveIpCamera: (camera: IpCamera) => {
    const existing = storageService.getIpCameras();
    patchCached("mahaffeys_ip_cameras", upsertItem("mahaffeys_ip_cameras", camera, existing));
  },
  removeIpCamera: (id: string) => {
    patchCached("mahaffeys_ip_cameras", removeItem("mahaffeys_ip_cameras", id, storageService.getIpCameras()));
  },

  // ── Shipments / Mills ─────────────────────────────────────────────────────
  getShipments: (): OutboundShipment[] => readCached("mahaffeys_shipments", []),
  saveShipment: (shipment: OutboundShipment) => {
    const existing = storageService.getShipments();
    patchCached("mahaffeys_shipments", upsertItem("mahaffeys_shipments", shipment, existing));
  },

  getMills: (): MillShipper[] => readCached("mahaffeys_mills", []),
  saveMill: (mill: MillShipper) => {
    const existing = storageService.getMills();
    patchCached("mahaffeys_mills", upsertItem("mahaffeys_mills", mill, existing));
  },

  // ── Team Ops ──────────────────────────────────────────────────────────────
  getTimeClockEntries: (): TimeClockEntry[] => readCached("mahaffeys_timeclock", []),
  saveTimeClockEntry: (entry: TimeClockEntry) => {
    const existing = storageService.getTimeClockEntries();
    patchCached("mahaffeys_timeclock", upsertItem("mahaffeys_timeclock", entry, existing));
  },

  getChecklistRuns: (): ChecklistRun[] => readCached("mahaffeys_checklists", []),
  saveChecklistRun: (run: ChecklistRun) => {
    const existing = storageService.getChecklistRuns();
    patchCached("mahaffeys_checklists", upsertItem("mahaffeys_checklists", run, existing));
  },

  getYardTasks: (): YardTask[] => readCached("mahaffeys_tasks", []),
  saveYardTask: (task: YardTask) => {
    const existing = storageService.getYardTasks();
    patchCached("mahaffeys_tasks", upsertItem("mahaffeys_tasks", task, existing));
  },

  getEquipment: (): EquipmentItem[] => readCached("mahaffeys_equipment", []),
    saveEquipment: (item: EquipmentItem) => {
      const existing = storageService.getEquipment();
      patchCached("mahaffeys_equipment", upsertItem("mahaffeys_equipment", item, existing));
    },
    removeEquipment: (id: string) => {
      patchCached("mahaffeys_equipment", removeItem("mahaffeys_equipment", id, storageService.getEquipment()));
    },

  getMaintenanceLogs: (): MaintenanceLogEntry[] => readCached("mahaffeys_maintenance_logs", []),
      saveMaintenanceLog: (log: MaintenanceLogEntry) => {
        const existing = storageService.getMaintenanceLogs();
        patchCached("mahaffeys_maintenance_logs", upsertItem("mahaffeys_maintenance_logs", log, existing));
      },
      removeMaintenanceLog: (id: string) => {
        patchCached("mahaffeys_maintenance_logs", removeItem("mahaffeys_maintenance_logs", id, storageService.getMaintenanceLogs()));
      },
  
    // ── Tools & Tool Checkouts ────────────────────────────────────────────────
    getTools: (): ToolItem[] => readCached("mahaffeys_tools", []),
    saveTool: (tool: ToolItem) => {
      const existing = storageService.getTools();
      patchCached("mahaffeys_tools", upsertItem("mahaffeys_tools", tool, existing));
    },
    removeTool: (id: string) => {
      patchCached("mahaffeys_tools", removeItem("mahaffeys_tools", id, storageService.getTools()));
    },
  
    getToolCheckouts: (): ToolCheckout[] => readCached("mahaffeys_tool_checkouts", []),
    saveToolCheckout: (checkout: ToolCheckout) => {
      const existing = storageService.getToolCheckouts();
      patchCached("mahaffeys_tool_checkouts", upsertItem("mahaffeys_tool_checkouts", checkout, existing));
    },
    removeToolCheckout: (id: string) => {
      patchCached("mahaffeys_tool_checkouts", removeItem("mahaffeys_tool_checkouts", id, storageService.getToolCheckouts()));
    },

  getRateHistory: (): MetalRateChangeLog[] => readCached("mahaffeys_rate_history", []),
  saveRateHistory: (log: MetalRateChangeLog) => {
    const existing = storageService.getRateHistory();
    patchCached("mahaffeys_rate_history", upsertItem("mahaffeys_rate_history", log, existing));
  },

  // ── Weight Activity Journal ───────────────────────────────────────────────
  // Newest-first, hard-capped so a busy platform can never grow storage
  // without bound. Events are emitted by scaleService's plateau detection.
  getScaleEvents: (): ScaleWeightEvent[] => readCached("mahaffeys_scale_events", []),

  addScaleEvent: (event: ScaleWeightEvent): ScaleWeightEvent => {
    const existing = storageService.getScaleEvents();
    // One truck crossing = one journal row. Multiple tabs / poll loops on the
    // same workstation detect the same plateau independently; drop a reading
    // that matches a just-recorded event on the same platform.
    const DUPLICATE_WINDOW_MS = 15000;
    const duplicate = existing.some((prior) =>
      prior.scaleId === event.scaleId &&
      prior.direction === event.direction &&
      Math.abs(prior.deltaLbs - event.deltaLbs) <= 5 &&
      Math.abs(prior.grossAfterLbs - event.grossAfterLbs) <= 25 &&
      Math.abs(new Date(prior.detectedAt).getTime() - new Date(event.detectedAt).getTime()) <= DUPLICATE_WINDOW_MS
    );
    if (!duplicate) {
      patchCached("mahaffeys_scale_events", [event, ...existing].slice(0, MAX_SCALE_EVENTS));
    }
    return event;
  },

  clearScaleEvents: (): void => patchCached("mahaffeys_scale_events", []),

  // ── Settings ──────────────────────────────────────────────────────────────
  getSettings: (): YardSettings => readCached("mahaffeys_settings", DEFAULT_SETTINGS),
  saveSettings: (settings: YardSettings) => patchCached("mahaffeys_settings", settings),

  /** Factory reset: clears every yard data key back to seed defaults. */
  resetToDefaults: (): void => {
    clearKeys([
      "mahaffeys_metals",
      METAL_PRICE_LAYOUT_KEY,
      "mahaffeys_car_rates",
      "mahaffeys_cat_codes",
      "mahaffeys_customers",
      "mahaffeys_tickets",
      "mahaffeys_pull_yard_vehicles",
      "mahaffeys_pull_parts",
      "mahaffeys_core_returns",
      "mahaffeys_admission_passes",
      "mahaffeys_container_drops",
      "mahaffeys_yard_bays",
      "mahaffeys_yard_layout",
      "mahaffeys_cash_drawer",
      "mahaffeys_nmvtis_logs",
      "mahaffeys_ip_cameras",
      "mahaffeys_shipments",
      "mahaffeys_mills",
      "mahaffeys_timeclock",
      "mahaffeys_checklists",
      "mahaffeys_tasks",
      "mahaffeys_equipment",
      "mahaffeys_maintenance_logs",
      "mahaffeys_rate_history",
      "mahaffeys_scale_events",
      "mahaffeys_tools",
      "mahaffeys_tool_checkouts",
      "mahaffeys_removed_inventory_vehicles",
      "mahaffeys_operations_goals",
      "mahaffeys_operations_alert_rules",
      "mahaffeys_operations_alerts",
      "mahaffeys_operations_summaries",
      "mahaffeys_settings",
      "mahaffeys_reconciliations",
      "mahaffeys_hiccups",
      "mahaffeys_hiccup_rules",
      "mahaffeys_hiccup_summary",
    ]);
  },

  // ── Operations ────────────────────────────────────────────────────────────
  getOperationsGoals: (): ShiftGoals => readCached("mahaffeys_operations_goals", DEFAULT_GOALS),
  saveOperationsGoals: (goals: ShiftGoals) => patchCached("mahaffeys_operations_goals", goals),

  getOperationsAlertRules: (): AlertRule[] => {
    // Backfill newly introduced default rules so existing workstations pick them up.
    const saved = readCached<AlertRule[]>("mahaffeys_operations_alert_rules", DEFAULT_ALERT_RULES);
    if (!Array.isArray(saved) || saved.length === 0) return DEFAULT_ALERT_RULES;
    const missing = DEFAULT_ALERT_RULES.filter((rule) => !saved.some((existing) => existing.key === rule.key));
    return missing.length ? [...saved, ...missing] : saved;
  },
  saveOperationsAlertRules: (rules: AlertRule[]) => patchCached("mahaffeys_operations_alert_rules", rules),

  getOperationsAlerts: (): OperationsAlert[] => readCached("mahaffeys_operations_alerts", []),
  saveOperationsAlert: (alert: OperationsAlert) => {
    const existing = storageService.getOperationsAlerts();
    patchCached("mahaffeys_operations_alerts", upsertItem("mahaffeys_operations_alerts", alert, existing));
  },

  getDailyManagerSummaries: (): DailyManagerSummary[] => readCached("mahaffeys_operations_summaries", []),
  saveDailyManagerSummary: (summary: DailyManagerSummary) => {
    const existing = storageService.getDailyManagerSummaries();
    // Keep only the latest per date
    const filtered = existing.filter((s) => s.date !== summary.date);
    patchCached("mahaffeys_operations_summaries", [...filtered, summary]);
  },

  // ── Reconciliation ──────────────────────────────────────────────────────────
  getReconciliations: (): ReconciliationEntry[] => readCached("mahaffeys_reconciliations", []),
  saveReconciliation: (entry: ReconciliationEntry) => {
    const existing = storageService.getReconciliations();
    patchCached("mahaffeys_reconciliations", upsertItem("mahaffeys_reconciliations", entry, existing));
  },

  // ── Operational Hiccups ─────────────────────────────────────────────────────
  getHiccups: (): OperationalHiccup[] => readCached("mahaffeys_hiccups", []),
  saveHiccup: (hiccup: OperationalHiccup) => {
    const existing = storageService.getHiccups();
    patchCached("mahaffeys_hiccups", upsertItem("mahaffeys_hiccups", hiccup, existing));
  },
  removeHiccup: (id: string) => {
    patchCached("mahaffeys_hiccups", removeItem("mahaffeys_hiccups", id, storageService.getHiccups()));
  },
  getHiccupRules: (): HiccupRule[] => readCached("mahaffeys_hiccup_rules", []),
  saveHiccupRules: (rules: HiccupRule[]) => patchCached("mahaffeys_hiccup_rules", rules),
  getHiccupSummary: (): HiccupSummary => readCached("mahaffeys_hiccup_summary", DEFAULT_HICCUPS),
  saveHiccupSummary: (summary: HiccupSummary) => patchCached("mahaffeys_hiccup_summary", summary),

  // ── Removed inventory ─────────────────────────────────────────────────────
  getRemovedInventoryVehicles: (): string[] => readCached("mahaffeys_removed_inventory_vehicles", []),
  markVehicleRemoved: (id: string) => {
    const existing = storageService.getRemovedInventoryVehicles();
    if (!existing.includes(id)) patchCached("mahaffeys_removed_inventory_vehicles", [...existing, id]);
  },

  // ── React integration helper ──────────────────────────────────────────────
  // Returns a subscription fn; call it to unsubscribe.
  subscribe,

  /** Refreshes the cache from a server snapshot or invalidates the stored value. */
  refreshCacheFromStorage(key: string, serverValue?: unknown): void {
    if (serverValue === undefined) cache.delete(key);
    else cache.set(key, serverValue);
    subscribers.get(key)?.forEach((fn) => fn());
  },
};
