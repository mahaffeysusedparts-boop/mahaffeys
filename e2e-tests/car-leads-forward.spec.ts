import { test, expect, type Page } from '@playwright/test';

const lead = {
  id: 'lead-1',
  sellerName: 'Jane Doe',
  location: 'Lancaster, SC',
  yearMakeModel: '2004 Honda Civic',
  runs: 'Yes',
  hasTitle: 'No',
  phone: '(864) 555-0199',
  otherInfo: 'Needs a tow',
  status: 'NEW',
  quotedAmount: null,
  notes: null,
  source: 'Wix Form',
  externalSubmissionId: 'sub-1',
  submittedAt: '2026-12-21T18:30:00.000Z',
  createdAt: '2026-12-21T18:30:01.000Z',
  updatedAt: '2026-12-21T18:30:01.000Z',
  forwards: [] as Array<Record<string, unknown>>,
};

async function mockYard(page: Page) {
  const user = { id: 'owner', fullName: 'Yard Owner', username: 'owner', role: 'admin', status: 'approved' };
  let current = { ...lead, forwards: [...lead.forwards] };
  await page.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    const method = route.request().method();
    let response: unknown = { ok: true };
    if (path === '/api/auth/status') response = { user, hasAdmin: true };
    else if (path === '/api/users') response = { users: [user] };
    else if (path === '/api/state') response = { state: { mahaffeys_settings: { yardName: 'Test Yard', scales: [] }, mahaffeys_tickets: [], mahaffeys_metals: [] } };
    else if (path === '/api/scale/status') response = { connected: false, weight: 0, unit: 'LBS', registry: [] };
    else if (path === '/api/leads' && method === 'GET') {
      response = {
        leads: [current],
        page: 1,
        pageSize: 50,
        total: 1,
        totalPages: 1,
        newCount: current.status === 'NEW' ? 1 : 0,
        counts: { NEW: current.status === 'NEW' ? 1 : 0, CALLED: 0, QUOTED: 0, FORWARDED: current.status === 'FORWARDED' ? 1 : 0, BOUGHT: 0, PASSED: 0 },
        webhookConfigured: true,
        smsConfigured: false,
        recentForwardNumbers: ['8035550100'],
      };
    } else if (path === '/api/leads/lead-1/forward' && method === 'POST') {
      const body = route.request().postDataJSON() as { phone: string; method: string };
      const forward = {
        id: 'fwd-1',
        leadId: 'lead-1',
        phone: body.phone,
        method: body.method,
        messageBody: 'Mahaffey lead',
        smsSent: false,
        forwardedBy: 'owner',
        forwardedByName: 'Yard Owner',
        forwardedAt: '2026-12-21T19:00:00.000Z',
      };
      current = { ...current, status: 'FORWARDED', forwards: [forward] };
      response = { ok: true, smsConfigured: false, smsSent: false, smsError: null, messageBody: 'Mahaffey lead', lead: current, forward };
    }
    await route.fulfill({ json: response });
  });
}

test('forwards a car lead to a phone number from the yard app', async ({ page }) => {
  await mockYard(page);
  await page.setViewportSize({ width: 820, height: 1180 });
  await page.goto('/leads');
  await expect(page.getByRole('heading', { name: 'Car Leads' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Jane Doe' })).toBeVisible();
  await expect(page.getByText('Lancaster, SC').first()).toBeVisible();
  await expect(page.getByText('Needs a tow').first()).toBeVisible();
  await page.getByRole('button', { name: 'Forward to Phone' }).click();
  await expect(page.getByRole('heading', { name: 'Forward to Phone' })).toBeVisible();
  await expect(page.getByText('Vehicle: 2004 Honda Civic')).toBeVisible();
  await page.getByRole('button', { name: '8035550100' }).click();
  await page.getByRole('button', { name: 'Copy Lead Text' }).click();
  await expect(page.getByText('Forwarded to 8035550100').first()).toBeVisible();
});
