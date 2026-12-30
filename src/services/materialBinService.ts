import { apiRequest } from './apiClient';
import type { MaterialBinEvent, MaterialBinMaterial, MaterialBinRecord, MaterialBinWeightAction } from '@/utils/materialBins';

export interface MaterialBinTicketHit {
  id: string;
  ticketNumber: string;
  material: string;
  netLbs: number;
  weighedAt: string;
}

export const materialBinService = {
  list: (includeArchived = false) =>
    apiRequest<{ bins: MaterialBinRecord[] }>(`/api/material-bins${includeArchived ? '?archived=1' : ''}`),
  materials: () => apiRequest<{ materials: MaterialBinMaterial[] }>('/api/material-bins/materials'),
  get: (code: string) =>
    apiRequest<{ bin: MaterialBinRecord; events: MaterialBinEvent[] }>(`/api/material-bins/${encodeURIComponent(code)}`),
  create: (body: { name: string; materialId: string; location?: string; notes?: string }) =>
    apiRequest<MaterialBinRecord>('/api/material-bins', { method: 'POST', body: JSON.stringify(body) }),
  update: (code: string, body: { name?: string; materialId?: string; location?: string; notes?: string }) =>
    apiRequest<MaterialBinRecord>(`/api/material-bins/${encodeURIComponent(code)}`, { method: 'PATCH', body: JSON.stringify(body) }),
  archive: (code: string, archived: boolean) =>
    apiRequest<MaterialBinRecord>(`/api/material-bins/${encodeURIComponent(code)}/archive`, { method: 'POST', body: JSON.stringify({ archived }) }),
  weigh: (code: string, body: {
    action: MaterialBinWeightAction;
    amountLbs: number;
    note?: string;
    confirmNegative?: boolean;
    sourceTicketId?: string;
    sourceLineId?: string;
  }) => apiRequest<{ bin: MaterialBinRecord; event: MaterialBinEvent }>(`/api/material-bins/${encodeURIComponent(code)}/weight`, {
    method: 'POST',
    body: JSON.stringify(body),
  }),
  correct: (code: string, body: { eventId?: string; balanceLbs?: number; note: string; confirmNegative?: boolean }) =>
    apiRequest<{ bin: MaterialBinRecord; event: MaterialBinEvent }>(`/api/material-bins/${encodeURIComponent(code)}/correct`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  tickets: (search: string) =>
    apiRequest<{ tickets: MaterialBinTicketHit[] }>(`/api/material-bins/tickets?q=${encodeURIComponent(search)}`),
};
