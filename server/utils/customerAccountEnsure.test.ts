import { beforeEach, describe, expect, it, vi } from 'vitest';
import { accountPasswordIsSet, ensureCustomerAccount } from './customerAuth';

describe('counter-created customer accounts', () => {
  const run = vi.fn();

  beforeEach(() => {
    run.mockReset();
  });

  it('creates a pending account for a newly typed counter customer with a phone', async () => {
    run
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] });
    const accountId = await ensureCustomerAccount('cust-new', '(864) 555-0100', run);
    expect(accountId).toMatch(/^cacc-/);
    expect(run.mock.calls[2][0]).toContain('INSERT INTO customer_accounts');
    expect(run.mock.calls[2][1][1]).toBe('cust-new');
    expect(run.mock.calls[2][1][2]).toBe('8645550100');
    expect(run.mock.calls[2][0]).toContain('FALSE');
  });

  it('does not create a second account when the phone is already linked', async () => {
    run
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [{ id: 'cacc-existing' }] });
    await expect(ensureCustomerAccount('cust-dup', '8645550100', run)).resolves.toBeNull();
    expect(run.mock.calls.some(call => String(call[0]).includes('INSERT INTO customer_accounts'))).toBe(false);
  });

  it('skips account creation when the counter customer has no usable phone', async () => {
    await expect(ensureCustomerAccount('cust-nophone', '555', run)).resolves.toBeNull();
    expect(run).not.toHaveBeenCalled();
  });

  it('treats a counter-created pending account as not yet password-ready', () => {
    expect(accountPasswordIsSet({ password_set: false, password_hash: 'pending' })).toBe(false);
    expect(accountPasswordIsSet({ password_set: true, password_hash: 'salt:hash' })).toBe(true);
  });
});
