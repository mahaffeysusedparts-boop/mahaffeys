import { afterEach, describe, expect, it, vi } from 'vitest';
vi.mock('./storageService', () => ({ storageService: { getSettings: () => ({ scales: [], currentScaleId: null }), getScaleWeightEvents: () => [], saveScaleWeightEvent: vi.fn() } }));
vi.mock('./diagnosticLogger', () => ({ diagnosticLogger: { hardware: vi.fn() } }));
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.resetModules(); });
describe('scale provider failure audit', () => {
  it('a frozen poll cannot leave the old stable reading connected beyond the existing watchdog interval', async () => {
    vi.useFakeTimers();
    const request = vi.fn().mockImplementation((url: string, options: RequestInit) => {
      if (String(url).includes('/api/scale/zeros')) return Promise.resolve({ ok: true, json: async () => ({ zeros: {} }) });
      if (request.mock.calls.filter((call) => String(call[0]).includes('/api/scale/status')).length <= 1) {
        return Promise.resolve({ ok: true, json: async () => ({ connected: true, weight: 1200, unit: 'LBS', isStable: true, isZero: false }) });
      }
      return new Promise((_resolve, reject) => options.signal?.addEventListener('abort', () => reject(new Error('Frozen poll aborted'))));
    });
    vi.stubGlobal('fetch', request);
    const { scaleService } = await import('./scaleService');
    await vi.advanceTimersByTimeAsync(0);
    expect(scaleService.getStatus()).toMatchObject({ connected: true, isStable: true, grossWeight: 1200 });
    await vi.advanceTimersByTimeAsync(11000);
    expect(scaleService.getStatus()).toMatchObject({ connected: false, isStable: false, grossWeight: 1200 });
  });

  it('eases live polling after the desk is idle and snaps back on touch', async () => {
    vi.useFakeTimers();
    const handlers = new Map<string, EventListener>();
    vi.stubGlobal('window', {
      addEventListener: (event: string, handler: EventListener) => { handlers.set(event, handler); },
      removeEventListener: () => {},
    });
    vi.stubGlobal('document', { visibilityState: 'visible', addEventListener: () => {} });
    const request = vi.fn().mockImplementation((url: string) => Promise.resolve({
      ok: true,
      json: async () => String(url).includes('/api/scale/zeros') ? { zeros: {} } : { connected: true, weight: 0, unit: 'LBS', isStable: true, isZero: true },
    }));
    vi.stubGlobal('fetch', request);
    const { scaleService } = await import('./scaleService');
    const stopLive = scaleService.requestLivePolling();
    await vi.advanceTimersByTimeAsync(0);
    request.mockClear();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(request.mock.calls.length).toBeGreaterThanOrEqual(8);
    await vi.advanceTimersByTimeAsync(21_000);
    request.mockClear();
    await vi.advanceTimersByTimeAsync(6_000);
    expect(request.mock.calls.length).toBeLessThanOrEqual(4);
    handlers.get('pointerdown')?.(new Event('pointerdown'));
    request.mockClear();
    await vi.advanceTimersByTimeAsync(2_000);
    expect(request.mock.calls.length).toBeGreaterThanOrEqual(3);
    stopLive();
  });
});
