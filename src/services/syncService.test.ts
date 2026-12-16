import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ request: vi.fn(), apply: vi.fn(), refresh: vi.fn() }));
vi.mock('./apiClient', () => ({ apiRequest: mocks.request }));
vi.mock('./authService', () => ({ authService: { getCurrentUser: () => ({ id: 'current-user' }) } }));
vi.mock('./sharedStorage', () => ({ sharedStorage: { applyServerValue: mocks.apply } }));
vi.mock('./storageService', () => ({ storageService: { refreshCacheFromStorage: mocks.refresh } }));
vi.mock('./offlineQueue', () => ({ offlineQueue: {} }));
vi.mock('sonner', () => ({ toast: { info: vi.fn(), success: vi.fn(), error: vi.fn() } }));
vi.mock('./diagnosticLogger', () => ({ diagnosticLogger: { warn: vi.fn(), sync: vi.fn(), debug: vi.fn() } }));

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  vi.stubGlobal('navigator', { onLine: true });
  vi.stubGlobal('window', { addEventListener: vi.fn(), dispatchEvent: vi.fn() });
  vi.stubGlobal('localStorage', {
    getItem: () => null,
    setItem: () => { throw new DOMException('Storage is full', 'QuotaExceededError'); },
  });
});

afterEach(() => vi.unstubAllGlobals());

describe('background sync alert recovery', () => {
  it('uses quota-aware persistence and keeps the full server snapshot in memory', async () => {
    const value = [{ id: 'remote-tool' }];
    mocks.request.mockResolvedValueOnce({
      entries: [{ key: 'mahaffeys_tools', value, updatedAt: new Date().toISOString(), updatedBy: 'other-user' }],
      serverTime: new Date().toISOString(), count: 1,
    });
    const { syncService } = await import('./syncService');
    await syncService.syncNow();
    expect(mocks.apply).toHaveBeenCalledWith('mahaffeys_tools', value);
    expect(mocks.refresh).toHaveBeenCalledWith('mahaffeys_tools', value);
    expect(syncService.getStatus().status).toBe('idle');
    expect(syncService.getStatus().lastError).toBeNull();
    syncService.stop();
  });

  it('reports poll failures to manual sync and clears the error after recovery', async () => {
    mocks.request.mockRejectedValueOnce(new Error('Server unavailable'));
    const { syncService } = await import('./syncService');
    await expect(syncService.syncNow()).rejects.toThrow('Server unavailable');
    expect(syncService.getStatus().status).toBe('error');
    expect(syncService.getStatus().lastError).toBe('Server unavailable');
    mocks.request.mockResolvedValueOnce({ entries: [], serverTime: new Date().toISOString(), count: 0 });
    await syncService.syncNow();
    expect(syncService.getStatus().status).toBe('idle');
    expect(syncService.getStatus().lastError).toBeNull();
    syncService.stop();
  });

  it('does not let a newer workstation copy overwrite historical financial fields', async () => {
    const remote = { id: 'history', ticketType: 'SCRAP_METAL', status: 'COMPLETED', finalPayout: 150, updatedAt: '2025-01-01' };
    const local = { ...remote, finalPayout: 0, status: 'PENDING', updatedAt: '2026-01-01' };
    vi.stubGlobal('localStorage', { getItem: () => JSON.stringify([local]) });
    mocks.request.mockResolvedValueOnce({
      entries: [{ key: 'mahaffeys_tickets', value: [remote], updatedAt: new Date().toISOString(), updatedBy: 'other-user' }],
      serverTime: new Date().toISOString(), count: 1,
    });
    const { syncService } = await import('./syncService');
    await syncService.syncNow();
    const applied = mocks.apply.mock.calls[0][1];
    expect(applied[0]).toMatchObject({ status: 'COMPLETED', finalPayout: 150 });
    syncService.stop();
  });

  it('merges only the ticket that changed and leaves the other local ticket in place', async () => {
    const store = new Map<string, string>([['mahaffeys_tickets', JSON.stringify([
      { id: 'keep', note: 'local' },
      { id: 'change', note: 'old', buying: { revision: 1 } },
    ])]]);
    vi.stubGlobal('localStorage', { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => store.set(key, value) });
    mocks.request
      .mockResolvedValueOnce({
        entries: [{ key: 'mahaffeys_tickets', changesOnly: true, updatedAt: new Date().toISOString(), updatedBy: 'other' }],
        serverTime: new Date().toISOString(),
        count: 1,
      })
      .mockResolvedValueOnce({
        changes: [{ id: 'change', document: { id: 'change', note: 'new', buying: { revision: 2 } }, removed: false, updatedAt: new Date().toISOString() }],
        serverTime: new Date().toISOString(),
      });
    const { syncService } = await import('./syncService');
    await syncService.syncNow();
    const applied = mocks.apply.mock.calls[0][1] as Array<{ id: string; note: string }>;
    expect(applied).toEqual([
      { id: 'keep', note: 'local' },
      { id: 'change', note: 'new', buying: { revision: 2 } },
    ]);
    expect(mocks.request.mock.calls[1][0]).toContain('/api/state/ticket-changes');
    syncService.stop();
  });
});
