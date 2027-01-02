import { describe, expect, it, vi } from 'vitest';
import { findReturningSellerByLicense, returningSellerFill } from './sellerLicenseMatch';

vi.mock('@/services/customerService', () => ({
  customerService: {
    list: vi.fn(async () => ({
      customers: [
        { id: 'a', fullName: 'Other', idNumber: 'XX', idState: 'SC', idType: 'Driver License', phone: '', address: '' },
        { id: 'b', fullName: 'Jane Seller', idNumber: 'DL-100', idState: 'SC', idType: 'Driver License', phone: '555', address: '1 Main', idPhotoUrl: '/api/uploads/jane', scrapPermitPhotoUrl: '/api/uploads/jane-permit' },
      ],
    })),
  },
}));

describe('returning seller match', () => {
  it('matches a registered customer by exact ID number without waiting on history', async () => {
    const match = await findReturningSellerByLicense('dl-100');
    expect(match?.id).toBe('b');
    expect(returningSellerFill(match!)).toMatchObject({
      fullName: 'Jane Seller', idNumber: 'DL-100', phone: '555', address: '1 Main', idPhotoUrl: '/api/uploads/jane', scrapPermitPhotoUrl: '/api/uploads/jane-permit',
    });
  });
});
