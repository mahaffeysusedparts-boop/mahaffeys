import { beforeEach, describe, expect, it, vi } from 'vitest';

const { requireUser, refreshSessionIfNeeded, loadOfficeTvSummary } = vi.hoisted(() => ({
  requireUser: vi.fn(),
  refreshSessionIfNeeded: vi.fn(),
  loadOfficeTvSummary: vi.fn(),
}));

vi.mock('nitro', () => ({ defineHandler: (handler: unknown) => handler }));
vi.mock('./auth', () => ({ requireUser, refreshSessionIfNeeded }));
vi.mock('./officeTvSummary', () => ({ loadOfficeTvSummary }));

import summaryRoute from '../routes/api/office-tv/summary.get';

const summary = summaryRoute as unknown as (event: object) => Promise<Record<string, unknown>>;

beforeEach(() => {
  vi.clearAllMocks();
  requireUser.mockResolvedValue({ id: 'staff', role: 'scale_operator' });
  refreshSessionIfNeeded.mockResolvedValue(undefined);
  loadOfficeTvSummary.mockResolvedValue({ today: { tickets: 2 }, recent: [{ material: 'Steel', pounds: 40 }] });
});

describe('office TV summary route', () => {
  it('requires a signed-in staff session and returns the compact summary', async () => {
    await expect(summary({})).resolves.toEqual({ today: { tickets: 2 }, recent: [{ material: 'Steel', pounds: 40 }] });
    expect(requireUser).toHaveBeenCalled();
    expect(refreshSessionIfNeeded).toHaveBeenCalled();
    expect(loadOfficeTvSummary).toHaveBeenCalled();
  });

  it('does not load yard totals when sign-in is missing', async () => {
    requireUser.mockRejectedValue(Object.assign(new Error('Authentication required'), { statusCode: 401 }));
    await expect(summary({})).rejects.toMatchObject({ statusCode: 401 });
    expect(loadOfficeTvSummary).not.toHaveBeenCalled();
  });
});
