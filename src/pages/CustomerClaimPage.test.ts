// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  session: vi.fn(async () => ({ profile: null })),
  accountStatus: vi.fn(),
  claim: vi.fn(),
}));

vi.mock('@/services/customerPortalService', () => ({
  customerPortalService: mocks,
}));

import CustomerClaimPage from './CustomerClaimPage';

async function renderClaim() {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(createElement(MemoryRouter, null, createElement(CustomerClaimPage)));
  });
  return { container, root };
}

describe('claim your profile page', () => {
  it('asks for the counter phone and does not show private profile details', async () => {
    const { container, root } = await renderClaim();
    expect(container.textContent).toContain('Claim your profile');
    expect(container.textContent).toContain('Been to the yard before?');
    expect(container.textContent).not.toContain('Yard Road');
    await act(async () => root.unmount());
    container.remove();
  });

  it('lets a returning customer set a password after the phone matches an unclaimed profile', async () => {
    mocks.accountStatus.mockResolvedValue({ status: 'needs_password' });
    const { container, root } = await renderClaim();
    const phone = container.querySelector('#claim-phone') as HTMLInputElement;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      setter?.call(phone, '8645550100');
      phone.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const form = container.querySelector('form')!;
    await act(async () => form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
    expect(mocks.accountStatus).toHaveBeenCalledWith('8645550100');
    expect(container.textContent).toContain('We found your yard profile — set a password to claim it.');
    expect(container.textContent).not.toContain('Jamie Seller');
    await act(async () => root.unmount());
    container.remove();
  });

  it('sends an already claimed phone to log in and an unknown phone to create an account', async () => {
    mocks.accountStatus.mockResolvedValueOnce({ status: 'ready' });
    const first = await renderClaim();
    const phone = first.container.querySelector('#claim-phone') as HTMLInputElement;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      setter?.call(phone, '8645550100');
      phone.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => first.container.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
    expect(first.container.textContent).toContain('already claimed');
    expect(first.container.querySelector('a[href="/customer/login"]')).toBeTruthy();
    await act(async () => first.root.unmount());
    first.container.remove();

    mocks.accountStatus.mockResolvedValueOnce({ status: 'none' });
    const second = await renderClaim();
    const phone2 = second.container.querySelector('#claim-phone') as HTMLInputElement;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      setter?.call(phone2, '8645550199');
      phone2.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => second.container.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
    expect(second.container.textContent).toContain('No yard profile matched that phone number.');
    expect(second.container.querySelector('a[href="/customer/signup?phone=8645550199"]')).toBeTruthy();
    await act(async () => second.root.unmount());
    second.container.remove();
  });
});
