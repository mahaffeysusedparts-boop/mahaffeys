import { beforeEach, describe, expect, it, vi } from 'vitest';

const { readBody, getQuery, query, createCustomerSession, hashPassword } = vi.hoisted(() => ({
  readBody: vi.fn(),
  getQuery: vi.fn(),
  query: vi.fn(),
  createCustomerSession: vi.fn(),
  hashPassword: vi.fn(() => 'salt:new-hash'),
}));

vi.mock('nitro', () => ({ defineHandler: (handler: unknown) => handler }));
vi.mock('nitro/h3', () => ({
  readBody,
  getQuery,
  createError: ({ statusCode, statusMessage }: { statusCode: number; statusMessage: string }) => Object.assign(new Error(statusMessage), { statusCode, statusMessage }),
}));
vi.mock('./db', () => ({ query }));
vi.mock('./customerAuth', async () => {
  const actual = await vi.importActual<typeof import('./customerAuth')>('./customerAuth');
  return { ...actual, createCustomerSession, hashPassword };
});

import claimRoute from '../routes/api/customer/claim.post';
import statusRoute from '../routes/api/customer/account-status.get';
import loginRoute from '../routes/api/customer/login.post';

const claim = claimRoute as unknown as (event: object) => Promise<{ profile: { id: string } }>;
const status = statusRoute as unknown as (event: object) => Promise<{ status: string }>;
const login = loginRoute as unknown as (event: object) => Promise<unknown>;

const pendingRow = {
  account_id: 'cacc-1', customer_id: 'cust-1', phone_digits: '8645550100', password_hash: 'pending', password_set: false,
  id: 'cust-1', full_name: 'Jamie Seller', phone: '8645550100', id_type: 'Driver License', id_number: 'SC998877',
  id_state: 'SC', address: '12 Yard Road', created_at: '2026-01-01', total_payouts: 0, total_weight_lbs: 0,
  id_photo_url: '/api/uploads/id', captured_plates: [], is_commercial: false, customer_code: 'MUP-EBD1F18F',
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe('first login for a counter-created account', () => {
  it('reports that a counter-created phone still needs a password', async () => {
    getQuery.mockReturnValue({ phone: '8645550100' });
    query.mockResolvedValue({ rows: [{ password_set: false, password_hash: 'pending' }] });
    await expect(status({})).resolves.toEqual({ status: 'needs_password' });
  });

  it('reports claimed and unknown phones without returning private profile details', async () => {
    getQuery.mockReturnValue({ phone: '8645550100' });
    query.mockResolvedValue({ rows: [{ password_set: true, password_hash: 'salt:hash' }] });
    await expect(status({})).resolves.toEqual({ status: 'ready' });
    query.mockResolvedValue({ rows: [] });
    const missing = await status({});
    expect(missing).toEqual({ status: 'none' });
    expect(JSON.stringify(missing)).not.toContain('Yard Road');
    expect(JSON.stringify(missing)).not.toContain('SC998877');
  });

  it('asks the customer to set a password instead of treating the login as invalid', async () => {
    readBody.mockResolvedValue({ phone: '8645550100', password: 'anything1' });
    query.mockResolvedValue({ rows: [pendingRow] });
    await expect(login({})).rejects.toMatchObject({ statusCode: 409, statusMessage: 'Account already exists. Set your password to sign in.' });
  });

  it('sets the password on the existing account and does not create a second customer', async () => {
    readBody.mockResolvedValue({ phone: '8645550100', password: 'long-enough' });
    query
      .mockResolvedValueOnce({ rows: [pendingRow] })
      .mockResolvedValueOnce({ rows: [] });
    const result = await claim({});
    expect(hashPassword).toHaveBeenCalledWith('long-enough');
    expect(query.mock.calls[1][0]).toContain('UPDATE customer_accounts SET password_hash');
    expect(query.mock.calls.some(call => String(call[0]).includes('INSERT INTO customers'))).toBe(false);
    expect(createCustomerSession).toHaveBeenCalledWith({}, 'cacc-1');
    expect(result.profile.id).toBe('cust-1');
  });
});
