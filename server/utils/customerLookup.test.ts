import { beforeEach, describe, expect, it, vi } from 'vitest';

const { requireUser, getQuery, query } = vi.hoisted(() => ({
  requireUser: vi.fn(),
  getQuery: vi.fn(),
  query: vi.fn(),
}));

vi.mock('nitro', () => ({ defineHandler: (handler: unknown) => handler }));
vi.mock('nitro/h3', () => ({ getQuery, createError: (error: object) => Object.assign(new Error(), error) }));
vi.mock('./auth', () => ({ requireUser }));
vi.mock('./db', () => ({ query }));

import lookupRoute from '../routes/api/customers/lookup.get';
import { lookupSearchParams, maskIdNumber, phoneDigits } from './customerLookup';

const lookup = lookupRoute as unknown as (event: object) => Promise<{ customers: Array<Record<string, unknown>> }>;

beforeEach(() => {
  vi.clearAllMocks();
  requireUser.mockResolvedValue({ id: 'operator', role: 'scale_operator' });
  query.mockResolvedValue({
    rows: [{
      id: 'cust-1', full_name: 'Jamie Seller', phone: '8645550100', id_type: 'Driver License', id_number: 'SC998877',
      id_state: 'SC', address: '12 Yard Road', vehicle_license_plate: 'ABC123', created_at: '2026-01-01', total_payouts: 0,
      total_weight_lbs: 0, id_photo_url: '/api/uploads/id', captured_plates: ['ABC123'], is_commercial: false,
      customer_code: 'MUP-AB12CD34', has_account: true,
    }],
  });
});

describe('customer lookup helpers', () => {
  it('normalizes phone, plate, and customer-code search terms', () => {
    expect(phoneDigits('(864) 555-0100')).toBe('8645550100');
    expect(maskIdNumber('SC998877')).toBe('••••8877');
    expect(lookupSearchParams('MUP-AB12CD34')).toMatchObject({ exact: 'MUP-AB12CD34', term: 'MUP-AB12CD34' });
  });
});

describe('counter lookup route', () => {
  it.each(['Jamie Seller', '8645550100', 'SC998877', 'MUP-AB12CD34', 'ABC123'])('searches by %s', async (term) => {
    getQuery.mockReturnValue({ q: term });
    const result = await lookup({});
    expect(requireUser).toHaveBeenCalled();
    expect(query.mock.calls[0][1][0]).toBe(term);
    expect(result.customers[0]).toMatchObject({
      fullName: 'Jamie Seller',
      phone: '8645550100',
      idLast4: '••••8877',
      hasIdPhoto: true,
      hasAccount: true,
      customerCode: 'MUP-AB12CD34',
      idNumber: 'SC998877',
      idPhotoUrl: '/api/uploads/id',
    });
  });

  it('rejects unauthenticated lookup', async () => {
    requireUser.mockRejectedValue(Object.assign(new Error('Authentication required'), { statusCode: 401 }));
    await expect(lookup({})).rejects.toMatchObject({ statusCode: 401 });
    expect(query).not.toHaveBeenCalled();
  });
});
