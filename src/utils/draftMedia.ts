import { uploadDataUrl } from '@/services/mediaService';

const DATA_URL = /^data:/i;

async function compactValue(value: unknown, path: string): Promise<unknown> {
  if (typeof value === 'string' && DATA_URL.test(value)) {
    return uploadDataUrl(value, `${path.replace(/[^\w.-]+/g, '-') || 'draft'}.jpg`);
  }
  if (Array.isArray(value)) {
    return Promise.all(value.map((entry, index) => compactValue(entry, `${path}-${index}`)));
  }
  if (value && typeof value === 'object') {
    const entries = await Promise.all(Object.entries(value as Record<string, unknown>).map(async ([key, entry]) => [key, await compactValue(entry, `${path}-${key}`)] as const));
    return Object.fromEntries(entries);
  }
  return value;
}

export async function compactDraftMedia(values: Record<string, unknown>): Promise<Record<string, unknown>> {
  return await compactValue(values, 'draft') as Record<string, unknown>;
}

export function stripDraftMedia(values: Record<string, unknown>): Record<string, unknown> {
  const walk = (value: unknown): unknown => {
    if (typeof value === 'string' && DATA_URL.test(value)) return undefined;
    if (Array.isArray(value)) return value.map(walk);
    if (value && typeof value === 'object') {
      return Object.fromEntries(Object.entries(value as Record<string, unknown>).flatMap(([key, entry]) => {
        const next = walk(entry);
        return next === undefined ? [] : [[key, next]];
      }));
    }
    return value;
  };
  return walk(values) as Record<string, unknown>;
}
