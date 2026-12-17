import { test, expect, type Page } from '@playwright/test';

async function mockPricing(page: Page, role: string) {
  const user = { id: 'pricing-test', username: role, fullName: role === 'admin' ? 'Ada Admin' : 'Alex Employee', role, status: 'approved' };
  await page.route('**/api/**', async route => {
    const path = new URL(route.request().url()).pathname;
    let response: unknown = { ok: true };
    if (path === '/api/auth/status') response = { user, hasAdmin: true };
    else if (path === '/api/users') response = { users: [user] };
    else if (path === '/api/printers') response = [];
    else if (path === '/api/state') response = {
      state: {
        mahaffeys_tickets: [],
        mahaffeys_metals: [{ id: 'steel', name: 'Steel', code: 'ST', category: 'Ferrous', ratePerLb: 0.08, description: 'Light iron' }],
        mahaffeys_car_rates: [{ id: 'car', categoryName: 'Passenger', description: 'Standard car', ratePerTon: 180, flatBonusWithCat: 40, flatBonusWithEngine: 25, flatBonusWithBattery: 8 }],
        mahaffeys_cat_codes: [{ id: 'cat-1', code: '17410', make: 'Toyota', category: 'Foreign Small', ptGrams: 1.2, pdGrams: 2.4, rhGrams: 0.2, avgMarketValue: 150 }],
        mahaffeys_settings: {
          yardName: 'Test Yard',
          scales: [],
          rolePageAccess: { yard_employee: ['dashboard', 'yard-map'], scale_operator: ['dashboard', 'tickets'] },
        },
      },
    };
    else if (path === '/api/scale/status') response = { connected: false, weight: 0, unit: 'LBS', isStable: false, isZero: true, registry: [] };
    else if (path === '/api/public/parts-prices') response = {
      version: 'v1', publishedAt: '2026-01-15T12:00:00Z', legacy: false,
      rows: [{ id: 'alt', category: 'Engine', name: 'Alternator', priceKind: 'fixed', price: '45.00', unit: 'each', core: '$10', warranty: '30 days', conditions: 'In stock' }],
    };
    else if (path === '/api/price-sheets') response = { drafts: [], history: [], activeVersion: null };
    await route.fulfill({ json: response });
  });
}

test('An employee with a custom page list can view every pricing section and cannot edit', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await mockPricing(page, 'yard_employee');
  await page.goto('/');
  await page.getByRole('button', { name: 'Open main menu', exact: true }).click();
  await page.getByRole('navigation', { name: 'Mobile navigation' }).getByRole('link', { name: 'Pricing', exact: true }).click();
  await expect(page).toHaveURL(/\/pricing$/);
  await expect(page.getByText('Steel')).toBeVisible();
  await expect(page.getByText('$0.08')).toBeVisible();
  await expect(page.getByText('Passenger')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add Metal Grade' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Reset Defaults' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Save vehicle rates' })).toHaveCount(0);
  await expect(page.getByText('View only. An administrator can change prices.')).toBeVisible();

  await page.getByRole('navigation', { name: 'Pricing sections' }).getByRole('link', { name: 'Part Pricing', exact: true }).click();
  await expect(page).toHaveURL(/section=parts/);
  await expect(page.getByRole('heading', { name: 'Parts prices' })).toBeVisible();
  await expect(page.locator('table').getByText('Alternator')).toBeVisible();
  await expect(page.getByLabel('Upload a representative price PDF')).toHaveCount(0);

  await page.getByRole('navigation', { name: 'Pricing sections' }).getByRole('link', { name: 'Cat Pricing', exact: true }).click();
  await expect(page).toHaveURL(/section=cats/);
  await expect(page.getByRole('cell', { name: '17410' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add Converter Code' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Edit', exact: true })).toHaveCount(0);
});

test('An administrator can open pricing edit controls', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await mockPricing(page, 'admin');
  await page.goto('/pricing');
  await expect(page.getByRole('button', { name: 'Add Metal Grade' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save vehicle rates' })).toBeVisible();
  await expect(page.getByLabel('Passenger Rate per ton')).toBeVisible();
  await page.getByRole('navigation', { name: 'Pricing sections' }).getByRole('link', { name: 'Part Pricing', exact: true }).click();
  await expect(page.getByLabel('Upload a representative price PDF')).toBeVisible();
  await page.getByRole('navigation', { name: 'Pricing sections' }).getByRole('link', { name: 'Cat Pricing', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Add Converter Code' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Edit 17410' })).toBeVisible();
});
