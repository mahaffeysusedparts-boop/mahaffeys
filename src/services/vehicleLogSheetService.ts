import { apiRequest } from './apiClient';
import type { LogSheetParseResult, LogSheetVisionStatus, ParsedLogSheetRow } from '@/types/vehicleLogSheet';
import type { PullYardVehicle } from '@/types/scrap';
import { sharedStorage } from './sharedStorage';

async function fileToBase64(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
    reader.onerror = () => reject(new Error('Unable to read the selected log sheet'));
    reader.readAsDataURL(file);
  });
}

export const vehicleLogSheetService = {
  status: () => apiRequest<LogSheetVisionStatus>('/api/yard-vehicles/log-sheet/status'),
  async parse(file: File) {
    if (file.size > 15 * 1024 * 1024) throw new Error('Log sheet must be 15 MB or smaller');
    return apiRequest<LogSheetParseResult>('/api/yard-vehicles/log-sheet/parse', {
      method: 'POST',
      body: JSON.stringify({ fileName: file.name, contentType: file.type, base64: await fileToBase64(file) }),
    });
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
