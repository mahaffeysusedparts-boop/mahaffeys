// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/services/customerPortalService', () => ({
  customerPortalService: {
    session: vi.fn(async () => ({ profile: null })),
    accountStatus: vi.fn(),
    login: vi.fn(),
    claim: vi.fn(),
  },
}));

import CustomerLoginPage from './CustomerLoginPage';
import CustomerSignupPage from './CustomerSignupPage';

describe('customer login and signup claim entry points', () => {
  it('shows a clear claim-your-profile link on login and signup', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    for (const Page of [CustomerLoginPage, CustomerSignupPage]) {
      const container = document.createElement('div');
      document.body.appendChild(container);
      const root = createRoot(container);
      await act(async () => root.render(createElement(MemoryRouter, null, createElement(Page))));
      expect(container.textContent).toContain('Been to the yard before?');
      expect(container.querySelector('a[href="/customer/claim"]')?.textContent).toContain('Claim your profile');
      await act(async () => root.unmount());
      container.remove();
    }
  });

  it('uses device-neutral signup copy and a desktop-friendly upload control', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => root.render(createElement(MemoryRouter, null, createElement(CustomerSignupPage))));
    expect(container.textContent).toContain('register from your phone or computer before you reach the counter');
    expect(container.textContent).toContain('Upload ID photo');
    expect(container.querySelector('#signup-id-upload')?.getAttribute('capture')).toBeNull();
    await act(async () => root.unmount());
    container.remove();
  });
});
