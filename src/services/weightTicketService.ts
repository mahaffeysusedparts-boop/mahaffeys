import { apiRequest } from './apiClient';
import type { WeightTicketDocument, WeightTicketEdit } from '@/utils/weightTicket';
import type { SplitWeightRecord } from '@/utils/splitWeigh';

export interface NewWeightTicket {
  driverName?: string;
  companyName?: string;
  truckNumber?: string;
  trailerNumber?: string;
  material?: string;
  grossLbs: number;
  tareLbs: number;
  weighedAt: string;
  stages?: SplitWeightRecord;
  source: 'PURCHASE' | 'WEIGHT_ONLY';
  sourceTicketId?: string;
  sourceLineId?: string;
  weighKey?: string;
}

export const weightTicketService = {
  list: (query: string) => apiRequest<{ tickets: WeightTicketDocument[] }>(`/api/weight-tickets?q=${encodeURIComponent(query)}`),
  create: (ticket: NewWeightTicket) => apiRequest<WeightTicketDocument>('/api/weight-tickets', { method: 'POST', body: JSON.stringify(ticket) }),
  get: (id: string) => apiRequest<WeightTicketDocument>(`/api/weight-tickets/${encodeURIComponent(id)}`),
  edit: (id: string, edit: WeightTicketEdit) => apiRequest<WeightTicketDocument>(`/api/weight-tickets/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(edit) }),
  markPrinted: (id: string) => apiRequest<WeightTicketDocument>(`/api/weight-tickets/${encodeURIComponent(id)}/print`, { method: 'POST' }),
};
