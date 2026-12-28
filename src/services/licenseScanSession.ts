import { scanLicenseFile, scanLicenseImage, type LicenseScanResult } from './licenseScanService';
import { hasUsableLicenseFields } from '@/utils/licenseOcr';

export type LicenseScanPhase = 'reading' | 'filled' | 'partial' | 'unreadable';

export interface LicenseScanSessionState {
  key: string;
  imageUrl: string;
  phase: LicenseScanPhase;
  result: LicenseScanResult | null;
}

type Listener = (state: LicenseScanSessionState) => void;

interface Session {
  state: LicenseScanSessionState;
  promise: Promise<LicenseScanResult>;
  listeners: Set<Listener>;
}

const sessions = new Map<string, Session>();
const SESSION_TTL_MS = 120_000;
const MAX_SESSIONS = 8;

function evictIdleSessions() {
  const now = Date.now();
  for (const [key, session] of sessions) {
    const finished = session.state.phase !== 'reading';
    const idle = finished && session.listeners.size === 0;
    const expired = idle && now - ((session as Session & { touchedAt?: number }).touchedAt ?? now) >= SESSION_TTL_MS;
    if (expired) sessions.delete(key);
  }
  while (sessions.size > MAX_SESSIONS) {
    const oldest = [...sessions.entries()].find(([, session]) => session.state.phase !== 'reading' && session.listeners.size === 0);
    if (!oldest) break;
    sessions.delete(oldest[0]);
  }
}

function touch(session: Session) {
  (session as Session & { touchedAt?: number }).touchedAt = Date.now();
  if (session.state.phase !== 'reading' && session.state.imageUrl.startsWith('data:')) {
    session.state = { ...session.state, imageUrl: '' };
  }
}

export function licenseScanKey(imageUrl: string): string {
  const value = imageUrl.trim();
  if (!value) return '';
  return `${value.length}:${value.slice(0, 48)}:${value.slice(-24)}`;
}

function phaseFor(result: LicenseScanResult): LicenseScanPhase {
  if (hasUsableLicenseFields(result) || result.status === 'READ') return result.status === 'READ' ? 'filled' : 'partial';
  if (result.status === 'PARTIAL') return 'partial';
  return 'unreadable';
}

function notify(session: Session) {
  for (const listener of session.listeners) listener(session.state);
}

function remember(imageUrl: string, promise: Promise<LicenseScanResult>): Promise<LicenseScanResult> {
  const key = licenseScanKey(imageUrl);
  const session: Session = {
    state: { key, imageUrl, phase: 'reading', result: null },
    promise,
    listeners: new Set(),
  };
  sessions.set(key, session);
  touch(session);
  void promise.then(result => {
    session.state = { key, imageUrl, phase: phaseFor(result), result };
    touch(session);
    notify(session);
    evictIdleSessions();
  }).catch(() => {
    session.state = { key, imageUrl, phase: 'unreadable', result: null };
    touch(session);
    notify(session);
    evictIdleSessions();
  });
  evictIdleSessions();
  return promise;
}

export function getLicensePhotoScan(imageUrl: string): LicenseScanSessionState | null {
  return sessions.get(licenseScanKey(imageUrl))?.state ?? null;
}

export function startLicensePhotoScan(imageUrl: string): Promise<LicenseScanResult> {
  const key = licenseScanKey(imageUrl);
  const existing = sessions.get(key);
  if (existing) return existing.promise;
  return remember(imageUrl, scanLicenseImage(imageUrl));
}

export function restartLicensePhotoScan(imageUrl: string): Promise<LicenseScanResult> {
  sessions.delete(licenseScanKey(imageUrl));
  return startLicensePhotoScan(imageUrl);
}

export function startLicenseFileScan(file: File, imageUrl: string): Promise<LicenseScanResult> {
  const key = licenseScanKey(imageUrl);
  const existing = sessions.get(key);
  if (existing) return existing.promise;
  return remember(imageUrl, scanLicenseFile(file).then(result => ({ ...result, previewDataUrl: result.previewDataUrl || imageUrl })));
}

export function publishLicensePhotoScan(imageUrl: string, result: LicenseScanResult): LicenseScanSessionState {
  const key = licenseScanKey(imageUrl);
  const existing = sessions.get(key);
  const state: LicenseScanSessionState = { key, imageUrl, phase: phaseFor(result), result };
  if (existing) {
    existing.state = state;
    existing.promise = Promise.resolve(result);
    notify(existing);
    return state;
  }
  sessions.set(key, { state, promise: Promise.resolve(result), listeners: new Set() });
  return state;
}

export function subscribeLicensePhotoScan(imageUrl: string, listener: Listener): () => void {
  const key = licenseScanKey(imageUrl);
  if (!sessions.has(key)) void startLicensePhotoScan(imageUrl);
  const session = sessions.get(key)!;
  session.listeners.add(listener);
  touch(session);
  listener(session.state);
  return () => { session.listeners.delete(listener); evictIdleSessions(); };
}

export function resetLicensePhotoScans() {
  sessions.clear();
}
