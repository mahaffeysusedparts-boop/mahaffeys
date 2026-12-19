import { apiRequest } from './apiClient';
import type { LogSheetParseJob, LogSheetParseResult, LogSheetVisionStatus, ParsedLogSheetRow } from '@/types/vehicleLogSheet';
import type { PullYardVehicle } from '@/types/scrap';
import { sharedStorage } from './sharedStorage';

const PARSE_POLL_MS = 800;
const PARSE_WAIT_MS = 15 * 60 * 1000;

async function fileToBase64(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
    reader.onerror = () => reject(new Error('Unable to read the selected log sheet'));
    reader.readAsDataURL(file);
  });
}

function sleep(ms: number, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error('Log sheet reading was cancelled'));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new Error('Log sheet reading was cancelled'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export const vehicleLogSheetService = {
  status: () => apiRequest<LogSheetVisionStatus>('/api/yard-vehicles/log-sheet/status'),
  job: (jobId: string) => apiRequest<LogSheetParseJob>(`/api/yard-vehicles/log-sheet/jobs/${jobId}`),
  async parse(file: File, options: { onProgress?: (job: LogSheetParseJob) => void; signal?: AbortSignal } = {}) {
    if (file.size > 15 * 1024 * 1024) throw new Error('Log sheet must be 15 MB or smaller');
    const started = await apiRequest<LogSheetParseJob>('/api/yard-vehicles/log-sheet/parse', {
      method: 'POST',
      body: JSON.stringify({ fileName: file.name, contentType: file.type, base64: await fileToBase64(file) }),
      signal: options.signal,
    });
    const deadline = Date.now() + PARSE_WAIT_MS;
    let job = started;
    while (Date.now() < deadline) {
      options.onProgress?.(job);
      if (job.status === 'completed') {
        if (!job.result) throw new Error('The log sheet finished without a review draft.');
        return job.result;
      }
      if (job.status === 'failed') throw new Error(job.error || 'Unable to read this log sheet');
      await sleep(PARSE_POLL_MS, options.signal);
      job = await vehicleLogSheetService.job(started.jobId);
    }
    throw new Error('Timed out waiting for the log sheet reader. Try again with a smaller scan.');
  },
  async importRows(rows: ParsedLogSheetRow[]) {
    const result = await apiRequest<{ imported: PullYardVehicle[]; vehicles: PullYardVehicle[]; skipped: number }>('/api/yard-vehicles/log-sheet/import', {
      method: 'POST',
      body: JSON.stringify({ rows }),
    });
    sharedStorage.applyServerValue('mahaffeys_pull_yard_vehicles', result.vehicles);
    return result;
  },
};
