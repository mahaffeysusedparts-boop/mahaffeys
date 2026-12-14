import { apiRequest } from '@/services/apiClient';
import type { CopartSettings, DayCloseout, EndOfDayEntry, PricedCopartLot, TrueProfitReport } from '@/utils/yardCloseout';

export interface EndOfDayResponse {
  entry: EndOfDayEntry | null;
  closeout: DayCloseout;
}

export interface CopartResponse {
  lots: PricedCopartLot[];
  settings: CopartSettings;
}

export interface CopartImportResult {
  inserted: number;
  updated: number;
  skipped: Array<{ row: number; reason: string }>;
}

export const yardCloseoutService = {
  getEndOfDay: (date: string) => apiRequest<EndOfDayResponse>(`/api/end-of-day/${date}`),
  listEndOfDay: () => apiRequest<{ entries: EndOfDayEntry[] }>('/api/end-of-day'),
  saveEndOfDay: (date: string, body: { junkyardSales: number; customerCount: number; notes?: string }) => apiRequest<EndOfDayResponse>(`/api/end-of-day/${date}`, {
    method: 'PUT', body: JSON.stringify(body),
  }),
  getCopart: () => apiRequest<CopartResponse>('/api/copart'),
  saveCopartSettings: (settings: Pick<CopartSettings, 'ratePerMile' | 'locationMiles' | 'sellerAccount' | 'defaultLocation'>) => apiRequest<{ settings: CopartSettings }>('/api/copart/settings', {
    method: 'PUT', body: JSON.stringify(settings),
  }),
  saveCopartLot: (lotNumber: string, body: Record<string, unknown>) => apiRequest<{ lot: PricedCopartLot }>(`/api/copart/lots/${encodeURIComponent(lotNumber)}`, {
    method: 'PUT', body: JSON.stringify(body),
  }),
  importCopart: (body: { csv: string } | { lots: unknown[] } | unknown[]) => apiRequest<CopartImportResult>('/api/copart/import', {
    method: 'POST', body: JSON.stringify(body),
  }),
  trueProfit: (days: number) => apiRequest<TrueProfitReport>(`/api/reports/true-profit?days=${days}`),
};
