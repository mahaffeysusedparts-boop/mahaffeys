import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

export const TESSERACT_CREATE_TIMEOUT_MS = 20_000;
export const TESSERACT_RECOGNIZE_TIMEOUT_MS = 25_000;
export const TESSERACT_TERMINATE_TIMEOUT_MS = 5_000;

const WORKER_RELATIVE = join('src', 'worker-script', 'node', 'index.js');

type TesseractWorker = {
  recognize: (image: Buffer) => Promise<{ data: { text?: string; confidence?: number } }>;
  terminate: () => Promise<unknown>;
};

type CreateWorker = (
  langs?: string,
  oem?: number,
  options?: Record<string, unknown>,
) => Promise<TesseractWorker>;

export type TesseractRecognizeResult = { text: string; confidence: number };

export type TesseractRecognizeDeps = {
  createWorker?: CreateWorker;
  workerPath?: string | null;
  corePath?: string | null;
  createTimeoutMs?: number;
  recognizeTimeoutMs?: number;
};

function unique(paths: string[]) {
  return [...new Set(paths.filter(Boolean))];
}

function packageDir(name: string) {
  try {
    const require = createRequire(import.meta.url);
    return dirname(require.resolve(`${name}/package.json`));
  } catch {
    return null;
  }
}

export function tesseractWorkerCandidates(cwd = process.cwd()) {
  const resolved = packageDir('tesseract.js');
  return unique([
    resolved ? join(resolved, WORKER_RELATIVE) : '',
    join(cwd, 'node_modules', 'tesseract.js', WORKER_RELATIVE),
    join(cwd, '.output', 'server', 'node_modules', 'tesseract.js', WORKER_RELATIVE),
    '/app/.output/server/node_modules/tesseract.js/src/worker-script/node/index.js',
    '/app/node_modules/tesseract.js/src/worker-script/node/index.js',
  ]);
}

export function tesseractCoreCandidates(cwd = process.cwd()) {
  const resolved = packageDir('tesseract.js-core');
  return unique([
    resolved ?? '',
    join(cwd, 'node_modules', 'tesseract.js-core'),
    join(cwd, '.output', 'server', 'node_modules', 'tesseract.js-core'),
    '/app/.output/server/node_modules/tesseract.js-core',
    '/app/node_modules/tesseract.js-core',
  ]);
}

export function resolveTesseractWorkerPath(cwd = process.cwd()) {
  return tesseractWorkerCandidates(cwd).find((path) => existsSync(path)) ?? null;
}

export function resolveTesseractCorePath(cwd = process.cwd()) {
  return tesseractCoreCandidates(cwd).find((path) => existsSync(join(path, 'tesseract-core-lstm.wasm.js')) || existsSync(join(path, 'package.json'))) ?? null;
}

function errorMessage(error: unknown, fallback: string) {
  if (error instanceof Error && error.message.trim()) return error.message;
  if (typeof error === 'string' && error.trim()) return error;
  return fallback;
}

async function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(message)), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

let sharedWorker: TesseractWorker | undefined;
let sharedWorkerPromise: Promise<TesseractWorker> | undefined;
let sharedQueue: Promise<unknown> = Promise.resolve();

async function createSharedWorker(deps: TesseractRecognizeDeps = {}): Promise<TesseractWorker> {
  const workerPath = deps.workerPath === undefined ? resolveTesseractWorkerPath() : deps.workerPath;
  if (!workerPath) {
    throw new Error('Tesseract OCR worker script was not found. Expected tesseract.js/src/worker-script/node/index.js.');
  }
  const createWorker = deps.createWorker ?? (await import('tesseract.js')).createWorker as unknown as CreateWorker;
  const corePath = deps.corePath === undefined ? resolveTesseractCorePath() : deps.corePath;
  return withTimeout(Promise.resolve().then(() => createWorker('eng', 1, {
    workerPath,
    ...(corePath ? { corePath } : {}),
    cachePath: tmpdir(),
    logger: () => {},
  })), deps.createTimeoutMs ?? TESSERACT_CREATE_TIMEOUT_MS, 'Tesseract OCR worker creation timed out.');
}

async function getSharedWorker(deps: TesseractRecognizeDeps = {}): Promise<TesseractWorker> {
  if (sharedWorker) return sharedWorker;
  if (!sharedWorkerPromise) {
    sharedWorkerPromise = createSharedWorker(deps).then(worker => {
      sharedWorker = worker;
      return worker;
    }).catch(error => {
      sharedWorkerPromise = undefined;
      throw error;
    });
  }
  return sharedWorkerPromise;
}

async function dropSharedWorker() {
  const worker = sharedWorker;
  sharedWorker = undefined;
  sharedWorkerPromise = undefined;
  if (!worker) return;
  try {
    await withTimeout(worker.terminate(), TESSERACT_TERMINATE_TIMEOUT_MS, 'Tesseract OCR worker terminate timed out.');
  } catch { /* next request will create a fresh worker */ }
}

/** Reuse one Tesseract worker across license fallbacks instead of creating and terminating per request. */
export function resetSharedTesseractWorker() {
  sharedWorker = undefined;
  sharedWorkerPromise = undefined;
  sharedQueue = Promise.resolve();
}

export async function recognizeWithSharedTesseract(bytes: Buffer, deps: TesseractRecognizeDeps = {}): Promise<TesseractRecognizeResult> {
  const run = sharedQueue.then(async () => {
    try {
      const worker = await getSharedWorker(deps);
      const result = await withTimeout(
        worker.recognize(bytes),
        deps.recognizeTimeoutMs ?? TESSERACT_RECOGNIZE_TIMEOUT_MS,
        'Tesseract OCR recognition timed out.',
      );
      return {
        text: String(result.data.text || ''),
        confidence: Number(result.data.confidence || 0),
      };
    } catch (error) {
      await dropSharedWorker();
      throw new Error(errorMessage(error, 'Tesseract OCR failed.'));
    }
  });
  sharedQueue = run.catch(() => {});
  return run;
}

export async function recognizeWithTesseract(bytes: Buffer, deps: TesseractRecognizeDeps = {}): Promise<TesseractRecognizeResult> {
  const workerPath = deps.workerPath === undefined ? resolveTesseractWorkerPath() : deps.workerPath;
  if (!workerPath) {
    throw new Error('Tesseract OCR worker script was not found. Expected tesseract.js/src/worker-script/node/index.js.');
  }
  if (!existsSync(workerPath) && deps.workerPath === undefined) {
    throw new Error(`Tesseract OCR worker script is missing at ${workerPath}.`);
  }

  const createTimeoutMs = deps.createTimeoutMs ?? TESSERACT_CREATE_TIMEOUT_MS;
  const recognizeTimeoutMs = deps.recognizeTimeoutMs ?? TESSERACT_RECOGNIZE_TIMEOUT_MS;
  const createWorker = deps.createWorker ?? (await import('tesseract.js')).createWorker as unknown as CreateWorker;
  const corePath = deps.corePath === undefined ? resolveTesseractCorePath() : deps.corePath;

  let worker: TesseractWorker | undefined;
  let workerError: unknown;
  const createPromise = Promise.resolve().then(() => createWorker('eng', 1, {
    workerPath,
    ...(corePath ? { corePath } : {}),
    cachePath: tmpdir(),
    logger: () => {},
    errorHandler: (error: unknown) => { workerError = error; },
  }));

  try {
    worker = await withTimeout(createPromise, createTimeoutMs, 'Tesseract OCR worker creation timed out.');
    if (workerError) throw workerError instanceof Error ? workerError : new Error(errorMessage(workerError, 'Tesseract OCR worker failed.'));
    const result = await withTimeout(
      worker.recognize(bytes),
      recognizeTimeoutMs,
      'Tesseract OCR recognition timed out.',
    );
    return {
      text: String(result.data.text || ''),
      confidence: Number(result.data.confidence || 0),
    };
  } catch (error) {
    throw new Error(errorMessage(error, 'Tesseract OCR failed.'));
  } finally {
    const pending = worker ?? await Promise.race([
      createPromise.then((created) => created).catch(() => undefined),
      new Promise<undefined>((resolve) => setTimeout(() => resolve(undefined), 50)),
    ]);
    if (pending) {
      try {
        await withTimeout(pending.terminate(), TESSERACT_TERMINATE_TIMEOUT_MS, 'Tesseract OCR worker terminate timed out.');
      } catch { /* worker already gone or stuck; request must still return */ }
    } else {
      void createPromise.then((late) => late.terminate()).catch(() => {});
    }
  }
}
