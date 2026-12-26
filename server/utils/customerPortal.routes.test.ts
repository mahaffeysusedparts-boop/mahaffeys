import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
  readBody, query, withTransaction, requireCustomer, getCustomerSession, createCustomerSession,
  clearCustomerSession, storeCustomerPhoto, listCustomerTickets, hashPassword, verifyPassword,
} = vi.hoisted(() => ({
  readBody: vi.fn(),
  query: vi.fn(),
  withTransaction: vi.fn(),
  requireCustomer: vi.fn(),
  getCustomerSession: vi.fn(),
  createCustomerSession: vi.fn(),
  clearCustomerSession: vi.fn(),
  storeCustomerPhoto: vi.fn(),
  listCustomerTickets: vi.fn(),
  hashPassword: vi.fn(() => 'salt:hash'),
  verifyPassword: vi.fn(),
}));

vi.mock('nitro', () => ({ defineHandler: (handler: unknown) => handler }));
vi.mock('nitro/h3', () => ({
  readBody,
  assertBodySize: vi.fn(),
  createError: ({ statusCode, statusMessage }: { statusCode: number; statusMessage: string }) => Object.assign(new Error(statusMessage), { statusCode, statusMessage }),
}));
vi.mock('./db', () => ({ query, withTransaction }));
vi.mock('./customerMedia', () => ({ storeCustomerPhoto }));
vi.mock('./customerTickets', () => ({ listCustomerTickets }));
vi.mock('./customerAuth', async () => {
  const actual = await vi.importActual<typeof import('./customerAuth')>('./customerAuth');
  return {
    ...actual,
    requireCustomer,
    getCustomerSession,
    createCustomerSession,
    clearCustomerSession,
    hashPassword,
    verifyPassword,
    allocateCustomerCode: async () => 'MUP-NEWCODE',
  };
});

import signupRoute from '../routes/api/customer/signup.post';
import loginRoute from '../routes/api/customer/login.post';
import logoutRoute from '../routes/api/customer/logout.post';
import profileGetRoute from '../routes/api/customer/profile.get';
import profilePatchRoute from '../routes/api/customer/profile.patch';
import ticketsRoute from '../routes/api/customer/tickets.get';
import sessionRoute from '../routes/api/customer/session.get';

const signup = signupRoute as unknown as (event: object) => Promise<{ profile: Record<string, unknown> }>;
const login = loginRoute as unknown as (event: object) => Promise<{ profile: Record<string, unknown> }>;
const logout = logoutRoute as unknown as (event: object) => Promise<{ ok: boolean }>;
const getProfile = profileGetRoute as unknown as (event: object) => Promise<{ profile: Record<string, unknown> }>;
const patchProfile = profilePatchRoute as unknown as (event: object) => Promise<{ profile: Record<string, unknown> }>;
const tickets = ticketsRoute as unknown as (event: object) => Promise<{ tickets: unknown[] }>;
const session = sessionRoute as unknown as (event: object) => Promise<{ profile: unknown }>;

const customerRow = {
  id: 'cust-1', full_name: 'Jamie Seller', phone: '8645550100', id_type: 'Driver License', id_number: '',
  id_state: 'SC', address: '12 Yard Road', created_at: '2026-01-01', total_payouts: 0, total_weight_lbs: 0,
  id_photo_url: '/api/uploads/id', captured_plates: [], is_commercial: false, customer_code: 'MUP-NEWCODE',
};

const sessionValue = {
  accountId: 'cacc-1',
  customerId: 'cust-1',
  phoneDigits: '8645550100',
  customer: {
    id: 'cust-1', fullName: 'Jamie Seller', phone: '8645550100', address: '12 Yard Road', idType: 'Driver License',
    idNumber: '', idState: 'SC', createdAt: '2026-01-01', totalPayouts: 0, totalWeightLbs: 0, isCommercial: false,
    idPhotoUrl: '/api/uploads/id', customerCode: 'MUP-NEWCODE',
  },
};

beforeEach(() => {
  vi.clearAllMocks();
  storeCustomerPhoto.mockResolvedValue('/api/uploads/id');
  createCustomerSession.mockResolvedValue(undefined);
  requireCustomer.mockResolvedValue(sessionValue);
  getCustomerSession.mockResolvedValue(sessionValue);
  query.mockResolvedValue({ rows: [] });
});

describe('customer portal routes', () => {
  it('creates a hashed customer account and session on signup', async () => {
    readBody.mockResolvedValue({
      fullName: 'Jamie Seller', phone: '(864) 555-0100', address: '12 Yard Road', password: 'long-enough',
      idPhotoDataUrl: 'data:image/jpeg;base64,abc',
    });
    withTransaction.mockImplementation(async (callback: (client: { query: typeof query }) => Promise<unknown>) => callback({
      query: vi.fn()
        .mockResolvedValueOnce({ rows: [] })
        .mockResolvedValueOnce({ rows: [] })
        .mockResolvedValueOnce({ rows: [] })
        .mockResolvedValueOnce({ rows: [customerRow] }),
    }));
    const result = await signup({});
    expect(hashPassword).toHaveBeenCalledWith('long-enough');
    expect(createCustomerSession).toHaveBeenCalled();
    expect(result.profile).toMatchObject({ fullName: 'Jamie Seller', phone: '(864) 555-0100', customerCode: 'MUP-NEWCODE' });
    expect(JSON.stringify(result)).not.toContain('long-enough');
    expect(JSON.stringify(result)).not.toContain('salt:hash');
  });

  it('logs in with phone and password, then logs out', async () => {
    readBody.mockResolvedValue({ phone: '8645550100', password: 'long-enough' });
    query.mockResolvedValue({ rows: [{ ...customerRow, account_id: 'cacc-1', customer_id: 'cust-1', phone_digits: '8645550100', password_hash: 'salt:hash', password_set: true }] });
    verifyPassword.mockReturnValue(true);
    const result = await login({});
    expect(createCustomerSession).toHaveBeenCalledWith({}, 'cacc-1');
    expect(result.profile.fullName).toBe('Jamie Seller');
    await logout({});
    expect(clearCustomerSession).toHaveBeenCalled();
  });

  it('updates contact info and returns only the signed-in customer tickets', async () => {
    readBody.mockResolvedValue({ phone: '8645550199', address: '99 New Road' });
    query
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [{ ...customerRow, phone: '8645550199', address: '99 New Road' }] });
    const updated = await patchProfile({});
    expect(updated.profile).toMatchObject({ phone: '8645550199', address: '99 New Road' });
    listCustomerTickets.mockResolvedValue([{ id: 'T-1', payoutTotal: 40 }]);
    await expect(tickets({})).resolves.toEqual({ tickets: [{ id: 'T-1', payoutTotal: 40 }] });
    expect(listCustomerTickets).toHaveBeenCalledWith('cust-1');
    await expect(getProfile({})).resolves.toMatchObject({ profile: { id: 'cust-1' } });
    await expect(session({})).resolves.toMatchObject({ profile: { id: 'cust-1' } });
  });
});
