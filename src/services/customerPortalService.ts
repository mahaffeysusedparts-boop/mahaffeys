import { apiRequest } from './apiClient';

export interface CustomerPortalProfile {
  id: string;
  fullName: string;
  phone: string;
  address: string;
  customerCode?: string;
  hasIdPhoto: boolean;
  idLast4: string;
  idType: string;
  createdAt: string;
}

export interface CustomerPortalTicket {
  id: string;
  createdAt: string;
  ticketType: 'CAR_SALVAGE' | 'SCRAP_METAL';
  status: string;
  items: Array<{ name: string; weightLbs?: number; amount?: number }>;
  payoutTotal: number;
  paymentMethod: string;
}

export const customerPortalService = {
  session: () => apiRequest<{ profile: CustomerPortalProfile | null }>('/api/customer/session'),
  signup: (input: { fullName: string; phone: string; address: string; password: string; idPhotoDataUrl: string; idNumber?: string; idState?: string; idType?: string }) =>
    apiRequest<{ profile: CustomerPortalProfile }>('/api/customer/signup', { method: 'POST', body: JSON.stringify(input) }),
  login: (phone: string, password: string) =>
    apiRequest<{ profile: CustomerPortalProfile }>('/api/customer/login', { method: 'POST', body: JSON.stringify({ phone, password }) }),
  claim: (phone: string, password: string) =>
    apiRequest<{ profile: CustomerPortalProfile }>('/api/customer/claim', { method: 'POST', body: JSON.stringify({ phone, password }) }),
  accountStatus: (phone: string) =>
    apiRequest<{ status: 'none' | 'ready' | 'needs_password' }>(`/api/customer/account-status?phone=${encodeURIComponent(phone)}`),
  logout: () => apiRequest<{ ok: boolean }>('/api/customer/logout', { method: 'POST' }),
  profile: () => apiRequest<{ profile: CustomerPortalProfile }>('/api/customer/profile'),
  updateProfile: (phone: string, address: string) =>
    apiRequest<{ profile: CustomerPortalProfile }>('/api/customer/profile', { method: 'PATCH', body: JSON.stringify({ phone, address }) }),
  tickets: () => apiRequest<{ tickets: CustomerPortalTicket[] }>('/api/customer/tickets'),
  uploadIdPhoto: (idPhotoDataUrl: string) =>
    apiRequest<{ profile: CustomerPortalProfile }>('/api/customer/id-photo', { method: 'POST', body: JSON.stringify({ idPhotoDataUrl }) }),
};
