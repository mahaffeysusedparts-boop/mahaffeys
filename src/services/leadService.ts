import { apiRequest } from './apiClient';

export const LEADS_CHANGED_EVENT = 'mahaffeys:leads-changed';

export type YesNoUnknown = 'Yes' | 'No' | 'Unknown';
export type LeadStatus = 'NEW' | 'CALLED' | 'QUOTED' | 'FORWARDED' | 'BOUGHT' | 'PASSED';
export type LeadForwardMethod = 'sms' | 'messages' | 'copy';

export interface LeadForward {
  id: string;
  leadId: string;
  phone: string;
  method: LeadForwardMethod;
  messageBody: string;
  smsSent: boolean;
  forwardedBy: string | null;
  forwardedByName: string | null;
  forwardedAt: string;
}

export interface Lead {
  id: string;
  sellerName: string;
  location: string;
  yearMakeModel: string;
  runs: YesNoUnknown;
  hasTitle: YesNoUnknown;
  phone: string;
  otherInfo: string | null;
  status: LeadStatus;
  quotedAmount: number | null;
  notes: string | null;
  source: string;
  externalSubmissionId: string | null;
  submittedAt: string;
  createdAt: string;
  updatedAt: string;
  forwards: LeadForward[];
}

export interface LeadCounts {
  NEW: number;
  CALLED: number;
  QUOTED: number;
  FORWARDED: number;
  BOUGHT: number;
  PASSED: number;
}

export interface LeadListResponse {
  leads: Lead[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  newCount: number;
  counts: LeadCounts;
  webhookConfigured: boolean;
  smsConfigured: boolean;
  recentForwardNumbers: string[];
}

export interface LeadInput {
  sellerName?: string;
  location?: string;
  yearMakeModel: string;
  phone: string;
  otherInfo?: string | null;
  runs?: YesNoUnknown;
  hasTitle?: YesNoUnknown;
  status?: LeadStatus;
  quotedAmount?: number | null;
  notes?: string | null;
}

export type LeadPatch = Partial<LeadInput>;

export interface LeadListParams {
  search?: string;
  status?: LeadStatus | 'ALL';
  page?: number;
  pageSize?: number;
}

export interface LeadForwardResult {
  ok: true;
  smsConfigured: boolean;
  smsSent: boolean;
  smsError: string | null;
  messageBody: string;
  lead: Lead;
  forward: LeadForward;
}

export function notifyLeadsChanged() {
  window.dispatchEvent(new Event(LEADS_CHANGED_EVENT));
}

export const leadService = {
  list({ search = '', status = 'ALL', page = 1, pageSize = 50 }: LeadListParams = {}) {
    const params = new URLSearchParams({
      search,
      status,
      page: String(page),
      pageSize: String(pageSize),
    });
    return apiRequest<LeadListResponse>(`/api/leads?${params.toString()}`);
  },

  async create(lead: LeadInput) {
    const created = await apiRequest<Lead>('/api/leads', {
      method: 'POST',
      body: JSON.stringify({ ...lead, source: 'Manual' }),
    });
    notifyLeadsChanged();
    return created;
  },

  async update(id: string, patch: LeadPatch) {
    const updated = await apiRequest<Lead>(`/api/leads/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    notifyLeadsChanged();
    return updated;
  },

  async forward(id: string, phone: string, method: LeadForwardMethod) {
    const result = await apiRequest<LeadForwardResult>(`/api/leads/${encodeURIComponent(id)}/forward`, {
      method: 'POST',
      body: JSON.stringify({ phone, method }),
    });
    notifyLeadsChanged();
    return result;
  },

  async remove(id: string) {
    const result = await apiRequest<{ ok: true; id: string }>(`/api/leads/${encodeURIComponent(id)}`, { method: 'DELETE' });
    notifyLeadsChanged();
    return result;
  },
};
