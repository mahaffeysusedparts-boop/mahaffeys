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

export const officeTvService = {
  summary: () => apiRequest<OfficeTvSummary>('/api/office-tv/summary'),
  weather: () => apiRequest<OfficeTvWeather>('/api/office-tv/weather'),
  scale: () => apiRequest<OfficeTvScaleReading>('/api/office-tv/scale'),
  cameraUrl: (src: string, nonce: number) => `/api/office-tv/camera/${encodeURIComponent(src)}?t=${nonce}`,
};
