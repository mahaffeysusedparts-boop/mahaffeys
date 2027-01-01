import { apiRequest } from './apiClient';
import type { OfficeTvSummary } from '@/utils/officeTvSummary';
import type { OfficeTvWeather } from '@/utils/officeTvWeather';

export interface OfficeTvScaleReading {
  name: string;
  connected: boolean;
  stale: boolean;
  weight: number | null;
  unit: 'LBS' | 'KG';
  isStable: boolean;
  updatedAt: string | null;
  offlineReason: string | null;
}

export interface OfficeTvShellyDevice {
  id: string;
  name: string;
  online: boolean;
  on: boolean | null;
  generation: 1 | 2 | null;
  error: string | null;
}

export const officeTvService = {
  summary: () => apiRequest<OfficeTvSummary>('/api/office-tv/summary'),
  weather: () => apiRequest<OfficeTvWeather>('/api/office-tv/weather'),
  scale: () => apiRequest<OfficeTvScaleReading>('/api/office-tv/scale'),
  shelly: () => apiRequest<{ devices: OfficeTvShellyDevice[] }>('/api/office-tv/shelly'),
  setShelly: (id: string, on: boolean) => apiRequest<OfficeTvShellyDevice>(`/api/office-tv/shelly/${encodeURIComponent(id)}`, {
    method: 'POST',
    body: JSON.stringify({ on, confirm: true }),
  }),
  cameraUrl: (src: string, nonce: number) => `/api/office-tv/camera/${encodeURIComponent(src)}?t=${nonce}`,
};
