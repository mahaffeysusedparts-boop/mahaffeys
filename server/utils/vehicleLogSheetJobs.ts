import { randomUUID } from 'node:crypto';
import type { LogSheetParseResult } from '../../src/types/vehicleLogSheet';
import { parseVehicleLogSheet, type LogSheetParseProgress } from './vehicleLogSheetExtract';

export const LOG_SHEET_JOB_TTL_MS = 30 * 60 * 1000;
export const LOG_SHEET_JOB_MAX_AGE_MS = 45 * 60 * 1000;

export type LogSheetJobStatus = 'queued' | 'processing' | 'completed' | 'failed';

export interface LogSheetParseJobView {
  jobId: string;
  status: LogSheetJobStatus;
  processedPages: number;
  totalPages: number;
  stage: string;
  result?: LogSheetParseResult;
  error?: string;
}

type ParseFn = typeof parseVehicleLogSheet;

interface LogSheetParseJob extends LogSheetParseJobView {
  userId: string;
  fileName: string;
  contentType?: string;
  bytes?: Buffer;
  existingStockNumbers: string[];
  createdAt: number;
  updatedAt: number;
  expiresAt: number;
  parse: ParseFn;
}

const jobs = new Map<string, LogSheetParseJob>();

function publicJob(job: LogSheetParseJob): LogSheetParseJobView {
  return {
    jobId: job.jobId,
    status: job.status,
    processedPages: job.processedPages,
    totalPages: job.totalPages,
    stage: job.stage,
    ...(job.status === 'completed' && job.result ? { result: job.result } : {}),
    ...(job.status === 'failed' && job.error ? { error: job.error } : {}),
  };
}

function jobErrorMessage(error: unknown) {
  if (error && typeof error === 'object') {
    const value = error as { statusMessage?: unknown; message?: unknown };
    if (typeof value.statusMessage === 'string' && value.statusMessage.trim()) return value.statusMessage;
    if (typeof value.message === 'string' && value.message.trim()) return value.message;
  }
  return 'The log sheet could not be read.';
}

export function cleanupExpiredLogSheetJobs(now = Date.now()) {
  for (const [jobId, job] of jobs) {
    const expired = now >= job.expiresAt || now - job.createdAt >= LOG_SHEET_JOB_MAX_AGE_MS;
    if (expired) jobs.delete(jobId);
  }
}

export function resetLogSheetJobsForTests() {
  jobs.clear();
}

async function runLogSheetParseJob(job: LogSheetParseJob) {
  job.status = 'processing';
  job.stage = 'starting';
  job.updatedAt = Date.now();
  try {
    if (!job.bytes) throw new Error('The uploaded log sheet is no longer available.');
    const result = await job.parse({
      fileName: job.fileName,
      bytes: job.bytes,
      contentType: job.contentType,
      existingStockNumbers: job.existingStockNumbers,
      onProgress: (progress: LogSheetParseProgress) => {
        job.processedPages = progress.processedPages;
        job.totalPages = progress.totalPages;
        job.stage = progress.stage;
        job.updatedAt = Date.now();
      },
    });
    job.status = 'completed';
    job.stage = 'completed';
    job.result = result;
    job.processedPages = result.pageCount;
    job.totalPages = result.pageCount;
    job.error = undefined;
  } catch (error) {
    job.status = 'failed';
    job.stage = 'failed';
    job.error = jobErrorMessage(error);
    job.result = undefined;
  } finally {
    job.bytes = undefined;
    job.updatedAt = Date.now();
    job.expiresAt = Date.now() + LOG_SHEET_JOB_TTL_MS;
  }
}

export function startLogSheetParseJob(input: {
  userId: string;
  fileName: string;
  bytes: Buffer;
  contentType?: string;
  existingStockNumbers: string[];
  parse?: ParseFn;
}): LogSheetParseJobView {
  cleanupExpiredLogSheetJobs();
  const now = Date.now();
  const job: LogSheetParseJob = {
    jobId: randomUUID(),
    userId: input.userId,
    fileName: input.fileName,
    contentType: input.contentType,
    bytes: input.bytes,
    existingStockNumbers: input.existingStockNumbers,
    parse: input.parse ?? parseVehicleLogSheet,
    status: 'queued',
    processedPages: 0,
    totalPages: 0,
    stage: 'queued',
    createdAt: now,
    updatedAt: now,
    expiresAt: now + LOG_SHEET_JOB_MAX_AGE_MS,
  };
  jobs.set(job.jobId, job);
  queueMicrotask(() => { void runLogSheetParseJob(job); });
  return publicJob(job);
}

export function getLogSheetParseJob(jobId: string, userId: string): LogSheetParseJobView | null {
  cleanupExpiredLogSheetJobs();
  const job = jobs.get(jobId);
  if (!job || job.userId !== userId) return null;
  return publicJob(job);
}

export async function waitForLogSheetParseJob(jobId: string, userId: string, timeoutMs = 5_000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const job = getLogSheetParseJob(jobId, userId);
    if (!job) return null;
    if (job.status === 'completed' || job.status === 'failed') return job;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  return getLogSheetParseJob(jobId, userId);
}
