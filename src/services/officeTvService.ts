import { apiRequest } from './apiClient';
import type { OfficeTvSummary } from '@/utils/officeTvSummary';

export const officeTvService = {
  summary: () => apiRequest<OfficeTvSummary>('/api/office-tv/summary'),
};
