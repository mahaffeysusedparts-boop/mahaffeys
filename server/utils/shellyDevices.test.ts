import { afterEach, describe, expect, it, vi } from 'vitest';
import { detectShellyGeneration, parseShellyDevices, readShellyDevice, resetShellyGenerationCache, setShellyDevice } from './shellyDevices';

afterEach(() => {
  resetShellyGenerationCache();
  vi.unstubAllGlobals();
});

describe('Shelly device config', () => {
  it('reads a JSON device list and ignores a bad host or missing name', () => {
    const devices = parseShellyDevices(JSON.stringify([
      { id: 'scale-light', name: 'Scale light', host: '192.168.1.80', channel: 0 },
      { id: 'bad', name: 'Nope', host: '8.8.8.8' },
      { id: 'missing-name', host: '192.168.1.81' },
    ]));
    expect(devices).toEqual([{ id: 'scale-light', name: 'Scale light', host: '192.168.1.80', port: 80, channel: 0, username: undefined, password: undefined }]);
  });

  it('detects Gen1 and Gen2 from /shelly and switches the matching API', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (String(url).endsWith('/shelly')) return Response.json({ gen: 2 });
      if (String(url).includes('Switch.GetStatus')) return Response.json({ output: false });
      if (String(url).includes('Switch.Set')) return Response.json({ was_on: false });
      throw new Error(`unexpected ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);
    const device = { id: 'scale-light', name: 'Scale light', host: '192.168.1.80', port: 80, channel: 0 };
    expect(await detectShellyGeneration(device)).toBe(2);
    expect(await readShellyDevice(device)).toMatchObject({ online: true, on: false, generation: 2 });
    process.env.SHELLY_DEVICES = JSON.stringify([device]);
    fetchMock.mockImplementation(async (url: string) => {
      if (String(url).includes('Switch.Set')) return Response.json({ was_on: false });
      if (String(url).includes('Switch.GetStatus')) return Response.json({ output: true });
      if (String(url).endsWith('/shelly')) return Response.json({ gen: 2 });
      throw new Error(`unexpected ${url}`);
    });
    const switched = await setShellyDevice('scale-light', true);
    expect(fetchMock.mock.calls.some((call) => String(call[0]).includes('/rpc/Switch.Set?id=0&on=true'))).toBe(true);
    expect(switched).toMatchObject({ id: 'scale-light', on: true });
    delete process.env.SHELLY_DEVICES;
  });

  it('marks an unreachable device offline', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('connect failed'); }));
    await expect(readShellyDevice({ id: 'scale-light', name: 'Scale light', host: '192.168.1.80', port: 80, channel: 0 }))
      .resolves.toMatchObject({ online: false, on: null });
  });
});
