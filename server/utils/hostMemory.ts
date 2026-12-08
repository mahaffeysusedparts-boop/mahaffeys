import { open } from "node:fs/promises";
import { freemem, totalmem } from "node:os";

/** Host meminfo is mounted here by Compose. Node's os.totalmem()/freemem() follow the container cgroup. */
export const DEFAULT_HOST_MEMINFO_PATH = "/host/proc/meminfo";
const PROC_MEMINFO_PATH = "/proc/meminfo";
const MAX_MEMINFO_BYTES = 65_536;
const KIB = 1024;

export type HostMemorySource = "host-meminfo" | "proc-meminfo" | "os";

export interface HostMemory {
  memoryTotal: number;
  memoryUsed: number;
  memoryAvailable: number;
  /** Null when swap could not be read. Zero means the host has no swap. */
  swapTotal: number | null;
  swapUsed: number | null;
  source: HostMemorySource;
}

interface MeminfoSnapshot {
  memoryTotal: number;
  memoryUsed: number;
  memoryAvailable: number;
  swapTotal: number;
  swapUsed: number;
}

export function parseMeminfo(text: string): MeminfoSnapshot | null {
  const values = new Map<string, number>();
  for (const line of text.split("\n")) {
    const match = /^([A-Za-z0-9_()]+):\s+(\d+)\s+kB$/i.exec(line.trim());
    if (!match) continue;
    const kibibytes = Number(match[2]);
    if (!Number.isSafeInteger(kibibytes)) continue;
    values.set(match[1], kibibytes * KIB);
  }

  const total = values.get("MemTotal");
  if (total === undefined || total <= 0) return null;

  const availableField = values.get("MemAvailable");
  const free = values.get("MemFree") ?? 0;
  const buffers = values.get("Buffers") ?? 0;
  const cached = values.get("Cached") ?? 0;
  const reclaimable = values.get("SReclaimable") ?? 0;
  const available = availableField !== undefined
    ? availableField
    : free + buffers + cached + reclaimable;
  const memoryAvailable = clamp(available, 0, total);
  const swapTotal = values.get("SwapTotal") ?? 0;
  const swapFree = values.get("SwapFree") ?? 0;

  return {
    memoryTotal: total,
    memoryAvailable,
    memoryUsed: total - memoryAvailable,
    swapTotal,
    swapUsed: clamp(swapTotal - swapFree, 0, swapTotal),
  };
}

export async function readHostMemory(options?: {
  hostPath?: string;
  procPath?: string;
  osMemory?: () => { total: number; free: number };
}): Promise<HostMemory> {
  const hostPath = options?.hostPath ?? (process.env.HOST_MEMINFO_PATH || DEFAULT_HOST_MEMINFO_PATH);
  const procPath = options?.procPath ?? PROC_MEMINFO_PATH;
  const host = await readParsed(hostPath);
  if (host) return { ...host, source: "host-meminfo" };

  if (procPath !== hostPath) {
    const proc = await readParsed(procPath);
    if (proc) return { ...proc, source: "proc-meminfo" };
  }

  const osMemory = options?.osMemory ?? (() => ({ total: totalmem(), free: freemem() }));
  const reading = osMemory();
  const memoryTotal = Number.isFinite(reading.total) && reading.total > 0 ? reading.total : 0;
  const memoryAvailable = Number.isFinite(reading.free) ? clamp(reading.free, 0, memoryTotal) : 0;
  return {
    memoryTotal,
    memoryAvailable,
    memoryUsed: memoryTotal - memoryAvailable,
    swapTotal: null,
    swapUsed: null,
    source: "os",
  };
}

async function readParsed(path: string): Promise<MeminfoSnapshot | null> {
  const text = await readBoundedText(path);
  if (!text) return null;
  return parseMeminfo(text);
}

/** Sequential read so virtual /proc files (size 0) still return their contents. */
async function readBoundedText(path: string): Promise<string | null> {
  if (!path) return null;
  let handle: Awaited<ReturnType<typeof open>> | undefined;
  try {
    handle = await open(path, "r");
    const chunks: Buffer[] = [];
    let total = 0;
    const buffer = Buffer.alloc(4096);
    while (total < MAX_MEMINFO_BYTES) {
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, null);
      if (bytesRead <= 0) break;
      total += bytesRead;
      chunks.push(Buffer.from(buffer.subarray(0, bytesRead)));
    }
    if (total >= MAX_MEMINFO_BYTES) return null;
    return Buffer.concat(chunks).toString("utf8");
  } catch {
    return null;
  } finally {
    await handle?.close();
  }
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}
