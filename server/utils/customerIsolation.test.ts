import { beforeEach, describe, expect, it, vi } from 'vitest';

const { query, getCookie, getRouterParam, readBody } = vi.hoisted(() => ({
  query: vi.fn(),
  getCookie: vi.fn(),
  getRouterParam: vi.fn(),
  readBody: vi.fn(),
}));

vi.mock('nitro', () => ({ defineHandler: (handler: unknown) => handler }));
vi.mock('nitro/h3', () => ({
  getCookie,
  getRouterParam,
  getQuery: () => ({}),
  readBody,
  createError: ({ statusCode, statusMessage }: { statusCode: number; statusMessage: string }) => Object.assign(new Error(statusMessage), { statusCode, statusMessage }),
  deleteCookie: vi.fn(),
  setCookie: vi.fn(),
}));
vi.mock('./db', () => ({ query }));
vi.mock('./audit', () => ({ auditFor: vi.fn(), recordAudit: vi.fn() }));

import customersRoute from '../routes/api/customers/index.get';
import customerGetRoute from '../routes/api/customers/[id].get';
import leadsRoute from '../routes/api/leads/index.get';
import uploadsRoute from '../routes/api/uploads/[id].get';
import ticketsRoute from '../routes/api/customer/tickets.get';
import photoRoute from '../routes/api/customer/id-photo.get';
import { CUSTOMER_SESSION_COOKIE } from './customerAuth';

const listCustomers = customersRoute as unknown as (event: object) => Promise<unknown>;
const getCustomer = customerGetRoute as unknown as (event: object) => Promise<unknown>;
const listLeads = leadsRoute as unknown as (event: object) => Promise<unknown>;
const getUpload = uploadsRoute as unknown as (event: object) => Promise<unknown>;
const listOwnTickets = ticketsRoute as unknown as (event: object) => Promise<{ tickets: Array<{ id: string }> }>;
const getOwnPhoto = photoRoute as unknown as (event: object) => Promise<Response>;

const ownCustomer = {
  account_id: 'cacc-1', customer_id: 'cust-own', phone_digits: '8645550100', password_hash: 'x',
  id: 'cust-own', full_name: 'Own Seller', phone: '8645550100', id_type: 'Driver License', id_number: 'OWN-1',
  id_state: 'SC', address: '1 Own St', created_at: '2026-01-01', total_payouts: 0, total_weight_lbs: 0,
  id_photo_url: '/api/uploads/11111111-1111-1111-1111-111111111111', captured_plates: [], is_commercial: false,
  customer_code: 'MUP-OWNCODE',
};

beforeEach(() => {
  vi.clearAllMocks();
  getCookie.mockImplementation((_event: object, name: string) => name === CUSTOMER_SESSION_COOKIE ? 'customer-token' : undefined);
  query.mockImplementation(async (sql: string, values: unknown[] = []) => {
    if (String(sql).includes('FROM customer_sessions')) return { rows: [ownCustomer] };
    if (String(sql).includes('FROM sessions')) return { rows: [] };
    if (String(sql).includes("document->>'customerId'")) {
      expect(values[0]).toBe('cust-own');
      return { rows: [{ document: { id: 'T-OWN', customerId: 'cust-own', ticketType: 'SCRAP_METAL', createdAt: '2026-01-02', status: 'COMPLETED', scrapLines: [], finalPayout: 12, payoutMethod: 'Cash' } }] };
    }
    if (String(sql).includes('FROM media_uploads')) {
      expect(values[0]).toBe('11111111-1111-1111-1111-111111111111');
      return { rows: [{ file_name: 'id.jpg', content_type: 'image/jpeg', content: Buffer.from('photo') }] };
    }
    return { rows: [] };
  });
});

describe('customer session isolation', () => {
  it('returns 401 on staff customer, leads, and upload endpoints', async () => {
    getRouterParam.mockReturnValue('cust-other');
    await expect(listCustomers({})).rejects.toMatchObject({ statusCode: 401 });
    await expect(getCustomer({})).rejects.toMatchObject({ statusCode: 401 });
    await expect(listLeads({})).rejects.toMatchObject({ statusCode: 401 });
    getRouterParam.mockReturnValue('11111111-1111-1111-1111-111111111111');
    await expect(getUpload({})).rejects.toMatchObject({ statusCode: 401 });
  });

  it('lets a customer read only their own tickets and ID photo', async () => {
    const tickets = await listOwnTickets({});
    expect(tickets.tickets.map(ticket => ticket.id)).toEqual(['T-OWN']);
    const photo = await getOwnPhoto({});
    expect(photo).toBeInstanceOf(Response);
    expect(query.mock.calls.some(call => String(call[0]).includes("document->>'customerId'") && call[1][0] === 'cust-other')).toBe(false);
  });

  it('does not treat a customer cookie as a staff session', async () => {
    const { getSessionUser } = await import('./auth');
    await expect(getSessionUser({} as never)).resolves.toBeNull();
  });
});
