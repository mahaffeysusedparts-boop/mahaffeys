import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  recognizeWithSharedTesseract,
  recognizeWithTesseract,
  resetSharedTesseractWorker,
  resolveTesseractCorePath,
  resolveTesseractWorkerPath,
  tesseractWorkerCandidates,
} from './tesseractOcr';

describe('tesseract OCR fallback', () => {
  it('resolves the worker script for local development installs', () => {
    const workerPath = resolveTesseractWorkerPath();
    expect(workerPath).toBeTruthy();
    expect(workerPath).toMatch(/tesseract\.js[/\\]src[/\\]worker-script[/\\]node[/\\]index\.js$/);
    expect(existsSync(workerPath!)).toBe(true);
    expect(tesseractWorkerCandidates('/app')).toContain('/app/.output/server/node_modules/tesseract.js/src/worker-script/node/index.js');
    expect(resolveTesseractCorePath()).toBeTruthy();
  });

  it('returns a clear error when the worker script cannot be resolved', async () => {
    await expect(recognizeWithTesseract(Buffer.from('sheet'), { workerPath: null })).rejects.toThrow(/worker script was not found/i);
  });

  it('times out instead of hanging when worker creation never finishes', async () => {
    await expect(recognizeWithTesseract(Buffer.from('sheet'), {
      workerPath: '/tmp/fake-tesseract-worker.js',
      createTimeoutMs: 40,
      createWorker: () => new Promise(() => {}),
    })).rejects.toThrow(/worker creation timed out/i);
  });

  it('times out recognition and still terminates the worker', async () => {
    let terminated = false;
    await expect(recognizeWithTesseract(Buffer.from('sheet'), {
      workerPath: '/tmp/fake-tesseract-worker.js',
      recognizeTimeoutMs: 40,
      createWorker: async () => ({
        recognize: () => new Promise(() => {}),
        terminate: async () => { terminated = true; },
      }),
    })).rejects.toThrow(/recognition timed out/i);
    expect(terminated).toBe(true);
  });

  it('returns OCR text when the worker succeeds', async () => {
    const result = await recognizeWithTesseract(Buffer.from('sheet'), {
      workerPath: '/tmp/fake-tesseract-worker.js',
      createWorker: async (_langs, _oem, options) => {
        expect(options?.workerPath).toBe('/tmp/fake-tesseract-worker.js');
        return {
          recognize: async () => ({ data: { text: '1042 Ford F-150', confidence: 88 } }),
          terminate: async () => {},
        };
      },
    });
    expect(result).toEqual({ text: '1042 Ford F-150', confidence: 88 });
  });

  it('reuses one shared worker across license fallback reads', async () => {
    resetSharedTesseractWorker();
    let created = 0;
    const createWorker = async () => {
      created += 1;
      return {
        recognize: async () => ({ data: { text: 'LICENSE', confidence: 70 } }),
        terminate: async () => {},
      };
    };
    const deps = { workerPath: '/tmp/fake-tesseract-worker.js', createWorker };
    await recognizeWithSharedTesseract(Buffer.from('one'), deps);
    await recognizeWithSharedTesseract(Buffer.from('two'), deps);
    expect(created).toBe(1);
    resetSharedTesseractWorker();
  });
});
