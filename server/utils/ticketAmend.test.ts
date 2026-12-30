import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Ticket } from '../../src/types/scrap';
import type { PublicUser } from './auth';

const mocks = vi.hoisted(() => ({
  query: vi.fn(),
  putState: vi.fn(),
  audit: vi.fn(),
  ticket: null as Ticket | null,
  metals: [{ id: 'steel', name: 'Steel', code: 'ST', category: 'Ferrous', ratePerLb: 0.1, description: '' }],
  projected: null as Ticket | null,
}));

vi.mock('nitro/h3', () => ({
  createError: ({ statusCode, statusMessage }: { statusCode: number; statusMessage: string }) => Object.assign(new Error(statusMessage), { statusCode }),
  getRouterParam: () => 'PAID-1',
  readBody: async () => ({ reason: 'Nope', revision: 4, notes: 'x' }),
  assertBodySize: vi.fn(),
}));
vi.mock('./db', () => ({ query: mocks.query, withTransaction: async (run: (client: unknown) => unknown) => run({ query: mocks.query }) }));
vi.mock('./audit', () => ({ recordAudit: mocks.audit, auditFor: (user: PublicUser, entry: object) => ({ ...entry, userId: user.id, userName: user.fullName }) }));
vi.mock('./financialState', () => ({
  lockFinancialState: vi.fn(),
  stateValue: async (_client: unknown, key: string) => key === 'mahaffeys_metals' ? mocks.metals : key === 'mahaffeys_cash_drawer' ? [{ id: 'float', timestamp: '2026-01-01T00:00:00Z', type: 'OPENING_FLOAT', amount: 100, balanceAfter: 100, operatorName: 'Admin' }] : key === 'mahaffeys_tickets' ? [mocks.ticket] : [],
  putState: mocks.putState,
}));
vi.mock('./ticketSync', () => ({ projectOneTicket: async (_client: unknown, ticket: Ticket) => { mocks.projected = ticket; } }));
vi.mock('./yardBinWeight', () => ({ applyTicketYardBinWeight: vi.fn(async () => []) }));
vi.mock('./inventory', () => ({ mergeInventory: (stored: unknown[]) => stored }));
vi.mock('./auth', () => ({ requireUser: vi.fn() }));
vi.mock('nitro', () => ({ defineHandler: (handler: unknown) => handler }));

import { executeTicketAmend } from './ticketAmend';
import amendRoute from '../routes/api/tickets/[id]/amend.post';

const admin = { id: 'admin', fullName: 'Ada Admin', username: 'ada', role: 'admin', status: 'approved' } as PublicUser;
const scale = { ...admin, id: 'scale', fullName: 'Sam Scale', role: 'scale_operator' } as PublicUser;

function paidTicket(): Ticket {
  return {
    id: 'PAID-1', ticketType: 'SCRAP_METAL', customerName: 'Pat Seller', createdAt: '2026-01-01T12:00:00Z', status: 'COMPLETED',
    grossTotal: 15, totalDeductions: 0, finalPayout: 15, payoutMethod: 'Cash', operatorName: 'Scale',
    scrapLines: [{ id: 'line-1', metalGradeId: 'steel', metalName: 'Steel', metalCategory: 'Ferrous', grossWeight: 200, tareWeight: 50, netWeight: 150, deductionPercent: 0, deductionLbs: 0, billableWeight: 150, ratePerLb: 0.1, lineTotal: 15 }],
    buying: { version: 1, revision: 4, stage: 'PAID', payment: { id: 'pay-1', amount: 15, method: 'Cash', paidAt: '2026-01-01T12:05:00Z', paidBy: 'Scale' } },
  };
}

beforeEach(() => {
  mocks.query.mockReset(); mocks.putState.mockReset(); mocks.audit.mockReset(); mocks.projected = null;
  mocks.ticket = paidTicket();
  mocks.query.mockImplementation(async (sql: string, params: unknown[] = []) => {
    if (sql.includes('FROM scrap_buying_tickets WHERE ticket_id')) return { rows: [{ document: mocks.ticket }] };
    if (sql.startsWith('UPDATE scrap_buying_tickets')) { mocks.ticket = JSON.parse(params[3] as string); return { rows: [] }; }
    if (sql.startsWith('UPDATE scrap_buying_lines') || sql.startsWith('INSERT INTO scrap_buying_lines') || sql.startsWith('INSERT INTO scrap_buying_events') || sql.startsWith('UPDATE scrap_buying_payments')) return { rows: [] };
    if (sql.includes('FROM scrap_buying_payments WHERE UPPER')) return { rows: [] };
    if (sql.includes('FROM customers WHERE id')) return { rows: [{ id: params[0] }] };
    if (sql.includes('FROM app_state')) return { rows: [{ value: [mocks.ticket] }] };
    return { rows: [] };
  });
});

describe('administrator ticket amend API', () => {
  it('lets an admin edit a paid ticket, writes audit before/after, and keeps original payment amount', async () => {
    const next = await executeTicketAmend('PAID-1', {
      reason: 'Wrong tare', revision: 4,
      scrapLines: [{ id: 'line-1', metalGradeId: 'steel', grossWeight: 200, tareWeight: 40, ratePerLb: 0.1 }],
    }, admin);
    expect(next.finalPayout).toBe(16);
    expect(next.buying?.payment?.amount).toBe(15);
    expect(next.adminEditHistory?.[0].changes.some((change) => change.field === 'finalPayout')).toBe(true);
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({
      action: 'purchase.amended',
      detail: expect.objectContaining({ reason: 'Wrong tare', changes: expect.any(Array) }),
    }));
    expect(mocks.putState).not.toHaveBeenCalled();
  });

  it('returns 403 for non-admin users', async () => {
    await expect(executeTicketAmend('PAID-1', { reason: 'Nope', revision: 4, notes: 'x' }, scale)).rejects.toMatchObject({ statusCode: 403 });
    const { requireUser } = await import('./auth');
    vi.mocked(requireUser).mockResolvedValue(scale);
    await expect((amendRoute as unknown as (event: object) => Promise<unknown>)({})).rejects.toMatchObject({ statusCode: 403 });
  });

  it('keeps voided tickets locked', async () => {
    mocks.ticket = { ...paidTicket(), status: 'VOIDED', buying: { ...paidTicket().buying!, stage: 'VOIDED' } };
    await expect(executeTicketAmend('PAID-1', { reason: 'Try edit', revision: 4, notes: 'x' }, admin)).rejects.toThrow('Voided tickets cannot be edited');
  });
});
