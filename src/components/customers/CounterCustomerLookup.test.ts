// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';

const lookup = vi.fn();
vi.mock('@/services/customerService', () => ({
  customerService: {
    lookup: (...args: unknown[]) => lookup(...args),
    create: vi.fn(),
  },
}));

import { CounterCustomerLookup } from './CounterCustomerLookup';

const seller = {
  id: 'cust-1',
  fullName: 'Jamie Seller',
  phone: '8645550100',
  idType: 'Driver License',
  idNumber: 'SC998877',
  idState: 'SC',
  address: '12 Yard Road',
  createdAt: '2026-01-01T00:00:00.000Z',
  totalPayouts: 0,
  totalWeightLbs: 0,
  isCommercial: false,
  idPhotoUrl: '/api/uploads/id-photo',
  customerCode: 'MUP-AB12CD34',
  hasAccount: true,
  hasIdPhoto: true,
  idMasked: '••••8877',
};

describe('counter customer lookup', () => {
  it('searches and fills the selected seller on one click', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    lookup.mockResolvedValue({ customers: [seller] });
    const onSelect = vi.fn();
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => root.render(createElement(CounterCustomerLookup, { onSelect })));
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 150)); });
    expect(container.textContent).toContain('Jamie Seller');
    expect(container.textContent).toContain('8645550100');
    expect(container.textContent).toContain('••••8877');
    expect(container.textContent).toContain('ID photo on file');
    expect(container.textContent).toContain('Self-registered');
    const result = [...container.querySelectorAll('button')].find(button => button.textContent?.includes('Jamie Seller'))!;
    await act(async () => result.click());
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({
      fullName: 'Jamie Seller',
      phone: '8645550100',
      address: '12 Yard Road',
      idNumber: 'SC998877',
      idPhotoUrl: '/api/uploads/id-photo',
    }));
    await act(async () => root.unmount());
    container.remove();
  });

  it.each(['Jamie', '8645550100', 'SC998877', 'MUP-AB12CD34'])('sends %s to the lookup API', async (term) => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    lookup.mockResolvedValue({ customers: [seller] });
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => root.render(createElement(CounterCustomerLookup, { onSelect: vi.fn() })));
    const input = container.querySelector('input') as HTMLInputElement;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      setter?.call(input, term);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 180)); });
    expect(lookup).toHaveBeenCalledWith(term, 12);
    await act(async () => root.unmount());
    container.remove();
  });
});
