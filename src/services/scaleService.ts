import { ScaleConfig, ScaleRegistryEntry, ScaleStatus, ScaleWeightEvent, WeightUnit, YardSettings } from '@/types/scrap';
import { applyScaleOffsets, fromPounds, toPounds } from '@/utils/scaleOffsets';
import { apiRequest } from './apiClient';
import type { ScaleZeroMap, ScaleZeroRecord } from '@/utils/scaleZeros';
import { diagnosticLogger } from './diagnosticLogger';
import { captureShedPhoto } from './scaleEvidenceCapture';
import { storageService } from './storageService';
import { isWorkstationIdle, noteScaleWeightChange, subscribeWorkstationIdle } from './workstationIdle';

type ScaleListener = (status: ScaleStatus) => void;

type ServerScaleStatus = {
  connected: boolean;
  connectionType: 'serial' | 'tcp';
  weight: number;
  unit: WeightUnit;
  isStable: boolean;
  isZero: boolean;
  updatedAt?: string;
  portName?: string;
  baudRate?: number;
  errorMessage?: string;
  /** All-scales registry snapshot (one entry per platform the server has seen). */
  registry?: ScaleRegistryEntry[];
};

// Circuit breaker states
type CircuitBreakerState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';

interface CircuitBreaker {
  state: CircuitBreakerState;
  failureCount: number;
  lastFailureTime: number;
  cooldownMs: number;
  maxFailures: number;
}

class ScaleService {
  private status: ScaleStatus = {
    weight: 0,
    unit: 'LBS',
    isStable: false,
    isZero: true,
    tareWeight: 0,
    grossWeight: 0,
    netWeight: 0,
    mode: 'SERVER',
    connected: false,
    stale: false,
  };

  private scales: ScaleConfig[] = [];
  private currentScaleId: string | null = null;

  // Zero and tare are pounds, kept per platform. The display unit is separate
  // so a pounds/kilograms toggle cannot leave tare in the wrong unit.
  private rawLbs = 0;
  private zeroOffsetLbs = 0;
  private tareLbs = 0;
  private displayUnit: WeightUnit = 'LBS';
  private tareTicketId: string | null = null;
  private openTicketId: string | null = null;
  private zeroByScale = new Map<string, ScaleZeroRecord>();
  private lastZeroPollAt = 0;
  private journals = new Map<string, { baseline: number | null; candidate: { grossLbs: number; seenAt: number } | null }>();
  private readonly JOURNAL_CANDIDATE_TTL_MS = 30000;
  private pollsInFlight = new Set<string>();
  private readonly STALE_MS = 4000;

  // All-scales registry mirrored from the server poll for the Scale Wall.
  private registry: ScaleRegistryEntry[] = [];

  private listeners = new Set<ScaleListener>();
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private liveConsumers = 0;
  private wallConsumers = 0;
  private lastOtherScalePollAt = 0;
  private lastNotified: ScaleStatus | null = null;
  private readonly LIVE_POLL_MS = 500;
  private readonly IDLE_LIVE_POLL_MS = 2000;
  private readonly BACKGROUND_POLL_MS = 5000;
  private readonly HIDDEN_POLL_MS = 15000;
  private lastMeaningfulGrossLbs: number | null = null;
  private requestInFlight = false;
  private circuitBreaker: CircuitBreaker = {
    state: 'CLOSED',
    failureCount: 0,
    lastFailureTime: 0,
    cooldownMs: 1000,
    maxFailures: 5,
  };
  private watchdogTimer: ReturnType<typeof setTimeout> | null = null;
  private watchdogTimeoutMs = 10000; // 10 seconds
  private lastPollConfirmedAt = 0;
  private pollAbort: AbortController | null = null;
  private reconnectAttempts = 0;
  private maxReconnectAttempts = 15;
  private baseReconnectDelay = 1000;
  private maxReconnectDelay = 30000;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private _isManualMode = false;
  private lastSuccessfulWeight = 0;
  private noiseFilterWindow: number[] = [];
  private readonly NOISE_WINDOW_SIZE = 5;
  private readonly NOISE_THRESHOLD = 0.5;

  constructor() {
    this.loadScales();
    this.startWatchdog();
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => this.restartPollTimer(true));
    }
    if (typeof window !== 'undefined') {
      subscribeWorkstationIdle(() => this.restartPollTimer(true));
    }
    // Start polling immediately — the Navbar HUD and journal depend on it even
    // before any scale-aware UI subscribes.
    this.connectServer();
  }

  public requestLivePolling(): () => void {
    this.liveConsumers += 1;
    this.restartPollTimer(true);
    return () => {
      this.liveConsumers = Math.max(0, this.liveConsumers - 1);
      this.restartPollTimer();
    };
  }

  public requestScaleWallPolling(): () => void {
    this.wallConsumers += 1;
    this.restartPollTimer(true);
    return () => {
      this.wallConsumers = Math.max(0, this.wallConsumers - 1);
      this.restartPollTimer();
    };
  }

  private pageHidden(): boolean {
    return typeof document !== 'undefined' && document.visibilityState === 'hidden';
  }

  private pollIntervalMs(): number {
    if (this.pageHidden()) return this.HIDDEN_POLL_MS;
    if (this.liveConsumers > 0) return isWorkstationIdle() ? this.IDLE_LIVE_POLL_MS : this.LIVE_POLL_MS;
    return this.BACKGROUND_POLL_MS;
  }

  private restartPollTimer(immediate = false): void {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    this.pollTimer = setInterval(() => void this.pollServer(), this.pollIntervalMs());
    if (immediate) void this.pollServer();
  }

  private loadScales() {
    const settings = storageService.getSettings() as YardSettings & { currentScaleId?: string | null };
    this.scales = settings.scales || [];
    // Legacy installs carry no currentScaleId field: adopt the default (or
    // first) platform once. An explicit "No Scale" (null) is respected.
    if (settings.currentScaleId === undefined && this.scales.length > 0) {
      this.currentScaleId = (this.scales.find((s) => s.isDefault) ?? this.scales[0]).id;
      this.persistCurrentScale();
    } else {
      this.currentScaleId = settings.currentScaleId ?? null;
    }
    const scale = this.scales.find((s) => s.id === this.currentScaleId);
    this.status.mode = scale ? scale.connectionType : 'SERVER';
  }

  private persistCurrentScale() {
    const settings = storageService.getSettings();
    settings.currentScaleId = this.currentScaleId;
    settings.scales = this.scales;
    storageService.saveSettings(settings);
  }

  public getScales(): ScaleConfig[] {
    return [...this.scales];
  }

  public getCurrentScaleId(): string | null {
    return this.currentScaleId;
  }

  public getCurrentScale(): ScaleConfig | null {
    return this.scales.find((s) => s.id === this.currentScaleId) ?? null;
  }

  /** Legacy configurations default to the original vehicle IN/OUT workflow. */
  public getCurrentWeighingMode(): ScaleConfig['weighingMode'] {
    return this.getCurrentScale()?.weighingMode ?? 'VEHICLE_IN_OUT';
  }

  public isCurrentScaleSingleWeight(): boolean {
    return this.getCurrentWeighingMode() === 'SINGLE_WEIGHT';
  }

  public setCurrentScale(id: string | null) {
    this.currentScaleId = id ?? null;
    const scale = this.scales.find((s) => s.id === this.currentScaleId);
    if (scale) {
      this.status.mode = scale.connectionType;
    } else {
      this.status.mode = 'SERVER';
    }

    this.zeroOffsetLbs = scale ? (this.zeroByScale.get(scale.id)?.offsetLbs ?? 0) : 0;

    this.noiseFilterWindow = [];
    this.status.connected = false;
    this.status.isStable = false;
    this.status.stale = true;
    this.persistCurrentScale();
    this.publishDisplay();
    // Trigger an immediate poll for the new scale
    void this.pollServer();
  }

  /** Re-reads scale configuration from storage (cross-workstation sync). */
  public reloadScales() {
    const previousScaleId = this.currentScaleId;
    this.loadScales();
    if (this.currentScaleId && !this.scales.some((s) => s.id === this.currentScaleId)) {
      // The active platform was deleted on another workstation.
      this.currentScaleId = null;
      this.status.mode = 'SERVER';
    }
    if (previousScaleId !== this.currentScaleId) {
      this.status.connected = false;
      this.status.isStable = false;
      this.tareLbs = 0;
      this.tareTicketId = null;
      this.zeroOffsetLbs = 0;
      this.noiseFilterWindow = [];
      this.publishDisplay();
      void this.pollServer();
    } else this.notify();
  }

  /**
   * Probes /api/scale/status with a platform's own parameters WITHOUT
   * switching the active scale. Used by the Settings "Test" button.
   */
  public async testScale(id: string): Promise<{ ok: boolean; message: string }> {
    const scale = this.scales.find((s) => s.id === id);
    if (!scale) return { ok: false, message: 'Scale not found — it may have been deleted' };
    const params = this.buildScaleParams(scale);
    try {
      const startedAt = Date.now();
      const response = await fetch(`/api/scale/status?${params.toString()}`, { cache: 'no-store' });
      if (!response.ok) {
        return { ok: false, message: `Scale host returned HTTP ${response.status}` };
      }
      const data = await response.json() as ServerScaleStatus;
      if (!data.connected) {
        return { ok: false, message: data.errorMessage || 'Host reached, but the platform is not reporting' };
      }
      const ms = Date.now() - startedAt;
      const via = data.portName
        ? `${data.portName}${data.baudRate ? ` @ ${data.baudRate} baud` : ''}`
        : scale.connectionType.replace('_', ' ');
      return {
        ok: true,
        message: `Connected via ${via} · reading ${Math.round(data.weight).toLocaleString()} ${data.unit} · ${ms} ms`,
      };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : 'Could not reach the scale host' };
    }
  }

  /**
   * All-scales snapshot for the Scale Wall — every configured platform with
   * its last known live status, regardless of which one is active.
   */
  public getAllScaleStatuses(): ScaleRegistryEntry[] {
    const byId = new Map(this.registry.map((entry) => [entry.scaleId, entry]));
    return this.scales.map((scale) => {
      const live = byId.get(scale.id);
      // Local config is always the freshest source of name/location.
      return live
        ? { ...live, name: scale.name, location: scale.location }
        : {
            scaleId: scale.id,
            name: scale.name,
            location: scale.location,
            connectionType: scale.connectionType,
            connected: false,
            weight: 0,
            unit: 'LBS' as WeightUnit,
            isStable: false,
          };
    });
  }

  public connectScale(id: string) {
    this.setCurrentScale(id);
  }

  public addScale(scale: Omit<ScaleConfig, 'id'>): ScaleConfig {
    const newScale: ScaleConfig = {
      ...scale,
      id: `scale-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    };
    this.scales = [...this.scales, newScale];
    this.persistCurrentScale();
    return newScale;
  }

  public updateScale(id: string, updates: Partial<Omit<ScaleConfig, 'id'>>): void {
    this.scales = this.scales.map((s) =>
      s.id === id ? { ...s, ...updates } : s,
    );
    this.persistCurrentScale();
    this.notify();
  }

  public deleteScale(id: string): void {
    this.scales = this.scales.filter((s) => s.id !== id);
    this.zeroByScale.delete(id);
    this.journals.delete(id);
    if (this.currentScaleId === id) {
      this.currentScaleId = null;
      this.status.mode = 'SERVER';
      this.tareLbs = 0;
      this.tareTicketId = null;
      this.zeroOffsetLbs = 0;
      this.publishDisplay();
    }
    this.persistCurrentScale();
    this.notify();
  }

  public getStatus(): ScaleStatus {
    return { ...this.status };
  }

  public subscribe(listener: ScaleListener): () => void {
    this.listeners.add(listener);
    listener(this.getStatus());
    this.connectServer();
    return () => this.listeners.delete(listener);
  }

  public connectServer() {
    void this.pollServer();
    if (!this.pollTimer) this.restartPollTimer();
  }

  public bindOpenTicket(ticketId: string | null) {
    if (this.openTicketId === ticketId) return;
    this.openTicketId = ticketId;
    this.clearTare();
  }

  public async setZero() {
    const scaleId = this.currentScaleId;
    if (!scaleId) throw new Error('Select a scale before zeroing');
    const record = await apiRequest<ScaleZeroRecord>('/api/scale/zero', {
      method: 'POST',
      body: JSON.stringify({ scaleId, offsetLbs: this.rawLbs }),
    });
    this.zeroByScale.set(scaleId, record);
    this.zeroOffsetLbs = record.offsetLbs;
    this.publishDisplay();
    return record;
  }

  public setTare() {
    this.tareLbs = this.rawLbs - this.zeroOffsetLbs;
    this.tareTicketId = this.openTicketId;
    this.publishDisplay();
  }

  public clearTare() {
    this.tareLbs = 0;
    this.tareTicketId = null;
    this.publishDisplay();
  }

  /** Truck in/out and weight-only tickets use the zeroed gross reading, never a leftover live tare. */
  public grossCaptureLbs(): number {
    return this.getStatus().grossWeight;
  }

  public setUnit(unit: WeightUnit) {
    if (this.displayUnit === unit) return;
    this.displayUnit = unit;
    this.publishDisplay();
  }

  public isManualMode(): boolean {
      return this._isManualMode;
    }

  public getReconnectAttempts(): number {
    return this.reconnectAttempts;
  }

  public getCircuitBreakerState(): CircuitBreakerState {
    return this.circuitBreaker.state;
  }

  // Manual entry mode - allows operators to enter weight manually when hardware is disconnected
    public setManualWeight(weight: number): void {
      this._isManualMode = true;
      this.lastSuccessfulWeight = weight;
      this.status.weight = weight;
      this.status.connected = false;
      this.rawLbs = toPounds(weight, this.displayUnit);
      this.publishDisplay();
      this.notify();
    }
  
    public clearManualMode(): void {
      this._isManualMode = false;
      this.connectServer();
    }

  private async pollServer() {
    if (this.circuitBreaker.state === 'OPEN') {
      const timeSinceFailure = Date.now() - this.circuitBreaker.lastFailureTime;
      if (timeSinceFailure < this.circuitBreaker.cooldownMs) return;
      this.circuitBreaker.state = 'HALF_OPEN';
    }
    const scales = this.scales;
    if (scales.length === 0) {
      await this.pollOne(null);
      return;
    }
    const current = scales.find((scale) => scale.id === this.currentScaleId) ?? scales[0];
    const pollOthers = !this.pageHidden() && (this.wallConsumers > 0 || Date.now() - this.lastOtherScalePollAt >= this.BACKGROUND_POLL_MS);
    if (pollOthers) this.lastOtherScalePollAt = Date.now();
    const targets = pollOthers ? scales : [current];
    await Promise.all(targets.map((scale) => this.pollOne(scale)));
    if (Date.now() - this.lastZeroPollAt >= 2000) {
      this.lastZeroPollAt = Date.now();
      await this.pollZeros();
    }
  }

  private async pollZeros() {
    try {
      const result = await apiRequest<{ zeros: ScaleZeroMap }>('/api/scale/zeros');
      this.zeroByScale = new Map(Object.entries(result.zeros ?? {}));
      const current = this.currentScaleId ? this.zeroByScale.get(this.currentScaleId) : undefined;
      const nextOffset = current?.offsetLbs ?? 0;
      if (nextOffset !== this.zeroOffsetLbs) {
        this.zeroOffsetLbs = nextOffset;
        this.publishDisplay();
      } else {
        this.publishDisplay();
      }
    } catch {
      // Keep the last known shared zero if this poll fails.
    }
  }

  private async pollOne(scale: ScaleConfig | null) {
    const key = scale?.id ?? 'host';
    if (this.pollsInFlight.has(key) || (scale === null && this.requestInFlight)) return;
    const active = (scale?.id ?? null) === this.currentScaleId;
    const abort = new AbortController();
    if (active || scale === null) this.pollAbort = abort;
    this.pollsInFlight.add(key);
    this.requestInFlight = true;
    const startedAt = Date.now();
    try {
      const params = scale ? this.buildScaleParams(scale) : new URLSearchParams();
      const response = await fetch(`/api/scale/status?${params.toString()}`, { cache: 'no-store', signal: abort.signal });
      if (!response.ok) throw new Error(`Scale server returned ${response.status}`);
      const serverStatus = await response.json() as ServerScaleStatus;
      if (abort.signal.aborted || Date.now() - startedAt >= this.watchdogTimeoutMs) throw new Error('Scale poll exceeded the watchdog interval');
      if (!Number.isFinite(serverStatus.weight) || !['LBS', 'KG'].includes(serverStatus.unit)) {
        throw new Error('Scale server returned an invalid reading');
      }
      if (serverStatus.registry) {
        const byId = new Map(this.registry.map((entry) => [entry.scaleId, entry]));
        for (const entry of serverStatus.registry) byId.set(entry.scaleId, entry);
        this.registry = [...byId.values()];
      }
      const fresh = !serverStatus.updatedAt || Date.now() - Date.parse(serverStatus.updatedAt) <= 8000;
      const grossLbs = toPounds(serverStatus.isStable ? serverStatus.weight : serverStatus.weight, serverStatus.unit);
      this.evaluateJournalEvent(scale, grossLbs, serverStatus.isStable && fresh, serverStatus.connected && fresh);
      if ((scale?.id ?? null) !== this.currentScaleId) return;
      if (this.lastMeaningfulGrossLbs === null || Math.abs(grossLbs - this.lastMeaningfulGrossLbs) >= 10) {
        this.lastMeaningfulGrossLbs = grossLbs;
        noteScaleWeightChange();
      }
      if (serverStatus.unit !== this.displayUnit) this.noiseFilterWindow = [];
      this.lastPollConfirmedAt = Date.now();
      this.circuitBreaker = { ...this.circuitBreaker, state: 'CLOSED', failureCount: 0, cooldownMs: 1000 };
      this.reconnectAttempts = 0;
      this._isManualMode = false;
      this.status.connected = serverStatus.connected;
      this.status.isStable = serverStatus.isStable && fresh;
      this.status.stale = !fresh;
      this.status.lastReadingAt = serverStatus.updatedAt ?? new Date().toISOString();
      this.status.portName = serverStatus.portName && serverStatus.baudRate
        ? `${serverStatus.portName} @ ${serverStatus.baudRate} baud`
        : serverStatus.portName;
      this.status.errorMessage = fresh ? serverStatus.errorMessage : 'The live reading is too old to capture.';
      if (serverStatus.isStable) this.noiseFilterWindow = [];
      const filteredWeight = serverStatus.isStable ? serverStatus.weight : this.applyNoiseFilter(serverStatus.weight);
      this.lastSuccessfulWeight = filteredWeight;
      this.rawLbs = toPounds(filteredWeight, serverStatus.unit);
      this.publishDisplay();
    } catch (error) {
      if (active || scale === null) this.handleFailure(error);
    } finally {
      this.pollsInFlight.delete(key);
      this.requestInFlight = this.pollsInFlight.size > 0;
    }
  }

  private handleFailure(error: unknown): void {
    const now = Date.now();
    const message = error instanceof Error ? error.message : 'Unknown error';

    // Update circuit breaker
    this.circuitBreaker.failureCount += 1;
    this.circuitBreaker.lastFailureTime = now;

    if (this.circuitBreaker.failureCount >= this.circuitBreaker.maxFailures) {
      this.circuitBreaker.state = 'OPEN';
      this.circuitBreaker.cooldownMs = Math.min(
        this.circuitBreaker.cooldownMs * 2,
        60000
      );
      this.scheduleReconnect();
    }

    this.status.connected = false;
    this.status.stale = true;
    this.status.isStable = false;
    this.status.errorMessage = message;

    // If we have a recent weight, keep showing it with manual mode indicator
    if (this.lastSuccessfulWeight > 0) {
          this._isManualMode = true;
        }

    this.notify();
  }

  private scheduleReconnect(): void {
    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      // Max reconnects reached - stay in manual mode
      diagnosticLogger.warn("ScaleService", "Max reconnect attempts reached, staying in manual mode");
      return;
    }

    // Exponential backoff with jitter
    const baseDelay = Math.min(
      this.baseReconnectDelay * Math.pow(2, this.reconnectAttempts),
      this.maxReconnectDelay
    );
    const jitter = Math.random() * baseDelay * 0.3; // ±30% jitter
    const delay = baseDelay + jitter;

    this.reconnectAttempts += 1;

    diagnosticLogger.hardware("ScaleService", `Scheduling reconnect attempt ${this.reconnectAttempts} in ${Math.round(delay)}ms`, {
      attempt: this.reconnectAttempts,
      delay,
      circuitBreakerState: this.circuitBreaker.state,
    });

    if (this.reconnectTimer) return;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      void this.pollServer();
      if (!this.status.connected) {
        this.scheduleReconnect();
      }
    }, delay);
  }

  private startWatchdog(): void {
    this.watchdogTimer = setInterval(() => {
      if (this.requestInFlight && Date.now() - this.lastPollConfirmedAt >= this.watchdogTimeoutMs) {
        this.status.connected = false;
        this.status.isStable = false;
        this.status.stale = true;
        this.status.errorMessage = 'Scale polling stopped responding. Last reading is not capturable.';
        this.pollAbort?.abort();
        this.notify();
      }
      if (this.lastPollConfirmedAt > 0 && Date.now() - this.lastPollConfirmedAt >= this.STALE_MS && !this.status.stale) {
        this.status.stale = true;
        this.status.isStable = false;
        this.notify();
      }
      if (this.circuitBreaker.state === 'OPEN' && this.reconnectAttempts < this.maxReconnectAttempts) {
        this.scheduleReconnect();
      }
    }, this.watchdogTimeoutMs);
  }

  private applyNoiseFilter(rawWeight: number): number {
    // Add to sliding window
    this.noiseFilterWindow.push(rawWeight);
    if (this.noiseFilterWindow.length > this.NOISE_WINDOW_SIZE) {
      this.noiseFilterWindow.shift();
    }

    // If window is full, check for noise
    if (this.noiseFilterWindow.length === this.NOISE_WINDOW_SIZE) {
      const variance = this.calculateVariance(this.noiseFilterWindow);
      if (variance > this.NOISE_THRESHOLD) {
        // Use median instead of raw value to filter noise
        const sorted = [...this.noiseFilterWindow].sort((a, b) => a - b);
        const median = sorted[Math.floor(sorted.length / 2)];
        this.lastSuccessfulWeight = median;
        return median;
      }
    }

    this.lastSuccessfulWeight = rawWeight;
    return rawWeight;
  }

  private calculateVariance(values: number[]): number {
    const mean = values.reduce((sum, v) => sum + v, 0) / values.length;
    return values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / values.length;
  }

  private publishDisplay() {
    const { grossPounds, netPounds } = applyScaleOffsets(this.rawLbs, this.zeroOffsetLbs, this.tareLbs);
    this.status.unit = this.displayUnit;
    this.status.grossWeight = fromPounds(grossPounds, this.displayUnit);
    this.status.tareWeight = fromPounds(this.tareLbs, this.displayUnit);
    this.status.netWeight = fromPounds(netPounds, this.displayUnit);
    this.status.weight = this.status.netWeight;
    this.status.isZero = Math.abs(grossPounds) <= 0.2;
    const zero = this.currentScaleId ? this.zeroByScale.get(this.currentScaleId) : undefined;
    this.status.zeroSetBy = zero?.setBy;
    this.status.zeroSetAt = zero?.setAt;
    this.status.tareTicketId = this.tareLbs > 0 ? this.tareTicketId : null;
    this.notify();
  }

  private usesHostPort(scale: ScaleConfig): boolean {
    if (scale.connectionType !== 'SERVER' || scale.portName || scale.webSocketUrl) return false;
    const candidates = this.scales.filter((item) => item.connectionType === 'SERVER' && !item.portName && !item.webSocketUrl);
    return (candidates.find((item) => item.isDefault) ?? candidates[0])?.id === scale.id;
  }

  private buildScaleParams(scale: ScaleConfig): URLSearchParams {
    const params = new URLSearchParams();
    params.set('scaleId', scale.id);
    params.set('connectionType', scale.connectionType);
    params.set('name', scale.name);
    if (scale.location) params.set('location', scale.location);
    if (scale.portName) params.set('portName', scale.portName);
    if (scale.baudRate) params.set('baudRate', String(scale.baudRate));
    if (scale.webSocketUrl) params.set('webSocketUrl', scale.webSocketUrl);
    if (this.usesHostPort(scale)) params.set('hostFallback', '1');
    return params;
  }

  /**
   * One journal per platform. A settled change is logged once, after a second
   * agreeing reading. Pausing does not move the baseline, so the truck is
   * still recorded when logging is turned back on.
   */
  private evaluateJournalEvent(scale: ScaleConfig | null, grossLbs: number, isStable: boolean, connected: boolean) {
    const journalKey = scale?.id ?? 'host';
    const journal = this.journals.get(journalKey) ?? { baseline: null, candidate: null };
    if (!connected || !isStable) {
      this.journals.set(journalKey, journal);
      return;
    }
    const settings = storageService.getSettings();
    if (settings.scaleEventLoggingEnabled === false) {
      this.journals.set(journalKey, journal);
      return;
    }
    const thresholdLbs = settings.scaleEventThresholdLbs && settings.scaleEventThresholdLbs > 0
      ? settings.scaleEventThresholdLbs
      : 20;
    if (journal.baseline === null) {
      this.journals.set(journalKey, { baseline: grossLbs, candidate: null });
      return;
    }
    const delta = grossLbs - journal.baseline;
    if (Math.abs(delta) < thresholdLbs) {
      journal.candidate = null;
      if (Math.abs(grossLbs) < thresholdLbs) journal.baseline = grossLbs;
      this.journals.set(journalKey, journal);
      return;
    }
    const candidate = journal.candidate;
    const expired = candidate !== null && Date.now() - candidate.seenAt > this.JOURNAL_CANDIDATE_TTL_MS;
    const confirmed = candidate !== null && !expired && Math.abs(candidate.grossLbs - grossLbs) < thresholdLbs;
    if (!confirmed) {
      journal.candidate = { grossLbs, seenAt: Date.now() };
      this.journals.set(journalKey, journal);
      return;
    }
    const event: ScaleWeightEvent = {
      id: `swe-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      scaleId: scale?.id ?? this.currentScaleId,
      scaleName: scale?.name ?? 'Unconfigured Scale',
      direction: delta > 0 ? 'ADDED' : 'REMOVED',
      deltaLbs: Math.round(Math.abs(delta)),
      grossAfterLbs: Math.round(grossLbs),
      detectedAt: new Date().toISOString(),
    };
    const before = storageService.getScaleEvents();
    storageService.addScaleEvent(event);
    const saved = storageService.getScaleEvents().some((row) => row.id === event.id);
    if (saved && !before.some((row) => row.id === event.id)) void this.attachEvidence(event);
    this.journals.set(journalKey, { baseline: grossLbs, candidate: null });
  }

  private async attachEvidence(event: ScaleWeightEvent) {
    const photo = await captureShedPhoto(event.scaleId);
    if (!photo.url) return;
    storageService.updateScaleEvent(event.id, { evidencePhotoUrl: photo.url, evidenceCapturedAt: photo.capturedAt });
  }

  private notify() {
    const status = this.getStatus();
    const previous = this.lastNotified;
    if (previous
      && previous.weight === status.weight
      && previous.grossWeight === status.grossWeight
      && previous.netWeight === status.netWeight
      && previous.tareWeight === status.tareWeight
      && previous.connected === status.connected
      && previous.isStable === status.isStable
      && previous.stale === status.stale
      && previous.unit === status.unit
      && previous.isZero === status.isZero
      && previous.errorMessage === status.errorMessage
      && previous.zeroSetBy === status.zeroSetBy
      && previous.zeroSetAt === status.zeroSetAt
      && previous.tareTicketId === status.tareTicketId) {
      return;
    }
    this.lastNotified = status;
    this.listeners.forEach((listener) => listener(status));
  }
}

export const scaleService = new ScaleService();