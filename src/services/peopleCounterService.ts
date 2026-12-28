import { apiRequest } from '@/services/apiClient';
import type { PeopleCounterConfig, PeopleCounterDay, PeopleCounterId } from '@/utils/peopleCounter';

export interface PeopleCounterLiveStatus {
  id: PeopleCounterId;
  name: string;
  stream: string;
  displayName: string;
  status: string;
  lastError: string;
  lastFrameAt: string;
  reconnects: number;
  today: {
    date: string;
    forward: number;
    reverse: number;
    downtimeSeconds: number;
    incomplete: boolean;
    gaps: Array<{ startedAt: string; endedAt?: string; seconds?: number; reason?: string }>;
    openGap?: { startedAt: string; reason?: string } | null;
  };
}

export interface PeopleCounterStatusResponse {
  enabled: boolean;
  worker: 'off' | 'up' | 'down';
  detector?: boolean;
  config: PeopleCounterConfig;
  counters: PeopleCounterLiveStatus[];
}

export const peopleCounterService = {
  status: () => apiRequest<PeopleCounterStatusResponse>('/api/people-counter/status'),
  days: (from: string, to: string) => apiRequest<{ enabled: boolean; days: PeopleCounterDay[] }>(`/api/people-counter/days?from=${from}&to=${to}`),
  correct: (date: string, body: { counterId: PeopleCounterId; forward: number | null; reverse: number | null; note?: string }) =>
    apiRequest<{ date: string; days: PeopleCounterDay[] }>(`/api/people-counter/days/${date}`, { method: 'PATCH', body: JSON.stringify(body) }),
  config: () => apiRequest<PeopleCounterConfig>('/api/people-counter/config'),
  saveConfig: (config: PeopleCounterConfig) => apiRequest<PeopleCounterConfig>('/api/people-counter/config', { method: 'PUT', body: JSON.stringify(config) }),
};
