import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { parseMeminfo, readHostMemory } from './hostMemory';

const SAMPLE = `
MemTotal:       16384000 kB
MemFree:         2000000 kB
MemAvailable:    8000000 kB
Buffers:          100000 kB
Cached:          4000000 kB
SwapCached:            0 kB
SwapTotal:       2097152 kB
SwapFree:        1048576 kB
HugePages_Total:       0
`;

let directory: string | undefined;
afterEach(async () => {
  if (directory) await rm(directory, { recursive: true, force: true });
  directory = undefined;
});

describe('host meminfo', () => {
  it('reports used RAM from MemAvailable and swap from SwapTotal/SwapFree', () => {
    const memory = parseMeminfo(SAMPLE);
    expect(memory).toEqual({
      memoryTotal: 16384000 * 1024,
      memoryAvailable: 8000000 * 1024,
      memoryUsed: 8384000 * 1024,
      swapTotal: 2097152 * 1024,
      swapUsed: 1048576 * 1024,
    });
  });

  it('estimates available memory when MemAvailable is absent and treats missing swap as none', () => {
    const memory = parseMeminfo('MemTotal: 1000 kB\nMemFree: 100 kB\nBuffers: 50 kB\nCached: 25 kB\nSReclaimable: 25 kB\n');
    expect(memory).toMatchObject({ memoryTotal: 1000 * 1024, memoryAvailable: 200 * 1024, memoryUsed: 800 * 1024, swapTotal: 0, swapUsed: 0 });
  });

  it('rejects totals that are missing or not in kibibytes', () => {
    expect(parseMeminfo('MemFree: 10 kB\n')).toBeNull();
    expect(parseMeminfo('MemTotal: 10 MB\n')).toBeNull();
    expect(parseMeminfo('')).toBeNull();
  });

  it('prefers the mounted host meminfo over the container file and the cgroup view', async () => {
    directory = await mkdtemp(join(tmpdir(), 'mahaffeys-meminfo-'));
    const hostPath = join(directory, 'host-meminfo');
    const procPath = join(directory, 'proc-meminfo');
    await writeFile(hostPath, 'MemTotal: 32000 kB\nMemAvailable: 8000 kB\nSwapTotal: 1000 kB\nSwapFree: 250 kB\n');
    await writeFile(procPath, 'MemTotal: 1000 kB\nMemAvailable: 1000 kB\n');
    const memory = await readHostMemory({ hostPath, procPath, osMemory: () => ({ total: 1, free: 1 }) });
    expect(memory).toMatchObject({ source: 'host-meminfo', memoryTotal: 32000 * 1024, memoryUsed: 24000 * 1024, swapTotal: 1000 * 1024, swapUsed: 750 * 1024 });
  });

  it('falls back to process meminfo, then to os memory without inventing swap', async () => {
    directory = await mkdtemp(join(tmpdir(), 'mahaffeys-meminfo-'));
    const procPath = join(directory, 'proc-meminfo');
    await writeFile(procPath, 'MemTotal: 4096 kB\nMemAvailable: 1024 kB\nSwapTotal: 0 kB\nSwapFree: 0 kB\n');
    const fromProc = await readHostMemory({ hostPath: join(directory, 'missing'), procPath, osMemory: () => ({ total: 9, free: 9 }) });
    expect(fromProc.source).toBe('proc-meminfo');
    expect(fromProc.swapTotal).toBe(0);

    const fromOs = await readHostMemory({
      hostPath: join(directory, 'missing'),
      procPath: join(directory, 'also-missing'),
      osMemory: () => ({ total: 5000, free: 1250 }),
    });
    expect(fromOs).toMatchObject({ source: 'os', memoryTotal: 5000, memoryUsed: 3750, swapTotal: null, swapUsed: null });
  });

  it('does not treat an oversized file as meminfo', async () => {
    directory = await mkdtemp(join(tmpdir(), 'mahaffeys-meminfo-'));
    const hostPath = join(directory, 'huge');
    await writeFile(hostPath, `MemTotal: 10 kB\n${'x'.repeat(70_000)}`);
    const memory = await readHostMemory({ hostPath, procPath: join(directory, 'missing'), osMemory: () => ({ total: 42, free: 10 }) });
    expect(memory.source).toBe('os');
  });
});
