import { describe, expect, it, vi } from 'vitest';
import { compactDraftMedia, stripDraftMedia } from './draftMedia';

vi.mock('@/services/mediaService', () => ({
  uploadDataUrl: async (value: string) => value.startsWith('data:') ? '/api/uploads/draft-photo' : value,
}));

describe('draft media compaction', () => {
  it('uploads large data-URL photos and keeps stored upload URLs', async () => {
    await expect(compactDraftMedia({
      notes: 'Keep notes',
      captures: { idPhotoUrl: 'data:image/jpeg;base64,abc', personPhotoUrl: '/api/uploads/person' },
    })).resolves.toEqual({
      notes: 'Keep notes',
      captures: { idPhotoUrl: '/api/uploads/draft-photo', personPhotoUrl: '/api/uploads/person' },
    });
  });

  it('can drop leftover data URLs without touching seller text', () => {
    expect(stripDraftMedia({ address: '100 Yard Rd', photoUrl: 'data:image/jpeg;base64,abc' })).toEqual({ address: '100 Yard Rd' });
  });
});
