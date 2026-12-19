import { afterEach, describe, expect, it } from 'vitest';
import type { LogSheetParseResult } from '../../src/types/vehicleLogSheet';
import {
  cleanupExpiredLogSheetJobs,
  getLogSheetParseJob,
  LOG_SHEET_JOB_TTL_MS,
  resetLogSheetJobsForTests,
  startLogSheetParseJob,
  waitForLogSheetParseJob,
} from './vehicleLogSheetJobs';

const sampleResult: LogSheetParseResult = {
  fileName: 'log.pdf',
  pageCount: 2,
  source: 'text-pdf',
  rows: [],
  warnings: [],
  existingStockNumbers: ['1000'],
};

afterEach(() => {
  resetLogSheetJobsForTests();
});

describe('log sheet parse jobs', () => {
  it('returns a queued job immediately and later exposes the parsed result', async () => {
    const started = startLogSheetParseJob({
      userId: 'user-1',
      fileName: 'log.pdf',
      bytes: Buffer.from('%PDF-1.4'),
      existingStockNumbers: ['1000'],
      parse: async (input) => {
        input.onProgress?.({ processedPages: 1, totalPages: 2, stage: 'reading-pages' });
        return sampleResult;
      },
    });
    expect(started.status).toBe('queued');
    expect(started.jobId).toMatch(/^[0-9a-f-]{36}$/i);
    expect(started.result).toBeUndefined();

    const finished = await waitForLogSheetParseJob(started.jobId, 'user-1');
    expect(finished).toMatchObject({
      jobId: started.jobId,
      status: 'completed',
      processedPages: 2,
      totalPages: 2,
      stage: 'completed',
      result: sampleResult,
    });
  });

  it('records page progress while a job is processing', async () => {
    let release: (() => void) | undefined;
    const started = startLogSheetParseJob({
      userId: 'user-1',
      fileName: 'log.pdf',
      bytes: Buffer.from('%PDF-1.4'),
      existingStockNumbers: [],
      parse: async (input) => {
        input.onProgress?.({ processedPages: 3, totalPages: 8, stage: 'reading-pages' });
        await new Promise<void>((resolve) => { release = resolve; });
        return { ...sampleResult, pageCount: 8 };
      },
    });

    const deadline = Date.now() + 1000;
    let current = getLogSheetParseJob(started.jobId, 'user-1');
    while (Date.now() < deadline && current?.stage !== 'reading-pages') {
      await new Promise((resolve) => setTimeout(resolve, 10));
      current = getLogSheetParseJob(started.jobId, 'user-1');
    }
    expect(current).toMatchObject({ status: 'processing', processedPages: 3, totalPages: 8, stage: 'reading-pages' });
    release?.();
    await waitForLogSheetParseJob(started.jobId, 'user-1');
  });

  it('stores a clear failure message and hides jobs from other users', async () => {
    const started = startLogSheetParseJob({
      userId: 'user-1',
      fileName: 'log.pdf',
      bytes: Buffer.from('%PDF-1.4'),
      existingStockNumbers: [],
      parse: async () => {
        throw Object.assign(new Error('The sheet could not be read.'), { statusMessage: 'The sheet could not be read. Try a clearer photo, or enter the rows manually after upload.' });
      },
    });
    const failed = await waitForLogSheetParseJob(started.jobId, 'user-1');
    expect(failed).toMatchObject({
      status: 'failed',
      stage: 'failed',
      error: 'The sheet could not be read. Try a clearer photo, or enter the rows manually after upload.',
    });
    expect(failed?.result).toBeUndefined();
    expect(getLogSheetParseJob(started.jobId, 'user-2')).toBeNull();
  });

  it('expires completed jobs so parse results do not stay in memory forever', async () => {
    const started = startLogSheetParseJob({
      userId: 'user-1',
      fileName: 'log.pdf',
      bytes: Buffer.from('%PDF-1.4'),
      existingStockNumbers: [],
      parse: async () => sampleResult,
    });
    await waitForLogSheetParseJob(started.jobId, 'user-1');
    expect(getLogSheetParseJob(started.jobId, 'user-1')?.status).toBe('completed');
    cleanupExpiredLogSheetJobs(Date.now() + LOG_SHEET_JOB_TTL_MS + 1);
    expect(getLogSheetParseJob(started.jobId, 'user-1')).toBeNull();
  });
});
