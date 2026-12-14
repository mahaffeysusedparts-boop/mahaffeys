import { expect, test, type Page } from '@playwright/test';

const closeout = {
  date: '2026-12-14',
  scalePayouts: { cash: 40, check: 100, other: 0, total: 140, ticketCount: 2 },
  junkyardSales: 200,
  customers: 4,
  averageSpentPerCustomer: 50,
  copartNet: 690,
  copartSoldCount: 1,
  millPayments: 500,
  millSettlementCount: 1,
  moneyIn: 1390,
  moneyOut: 140,
  profit: 1250,
  junkyardSalesEntered: true,
};

const entry = {
  date: '2026-12-14', junkyardSales: 200, customerCount: 4, notes: 'gate was busy',
  enteredById: 'ada', enteredByName: 'Ada Manager', enteredAt: '2026-12-15T01:00:00Z',
  updatedById: 'ada', updatedByName: 'Ada Manager', updatedAt: '2026-12-15T01:00:00Z',
};

async function mockYard(page: Page, role = 'admin') {
  const user = { id: 'closeout-user', username: 'ada', fullName: 'Ada Manager', role, status: 'approved' };
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    const method = route.request().method();
    let response: unknown = { ok: true };
    if (path === '/api/auth/status') response = { user, hasAdmin: true };
    else if (path === '/api/users') response = { users: [user] };
    else if (path === '/api/state') response = { state: { mahaffeys_settings: { yardName: 'Mahaffey\'s Used Cars & Parts', scales: [] }, mahaffeys_end_of_day: [], mahaffeys_copart_lots: [], mahaffeys_copart_settings: { sellerAccount: 'HJB3', ratePerMile: 3, locationMiles: { 'SC-Columbia': 70 }, defaultLocation: 'SC-Columbia' } } };
    else if (path.startsWith('/api/end-of-day/') && method === 'PUT') response = { entry, closeout: { ...closeout, date: path.split('/').pop() } };
    else if (path.startsWith('/api/end-of-day/')) response = { entry: null, closeout: { ...closeout, junkyardSalesEntered: false, customers: null, averageSpentPerCustomer: null, junkyardSales: 0, profit: 1050 } };
    else if (path === '/api/copart') response = { settings: { ratePerMile: 3, locationMiles: { 'SC-Columbia': 70 }, sellerAccount: 'HJB3', defaultLocation: 'SC-Columbia', updatedById: null, updatedByName: null, updatedAt: null }, lots: [{ lotNumber: '41234567', vin: '1HGCM82633A004352', year: 2003, make: 'Honda', model: 'Accord', saleDate: '2026-12-14', auctionLocation: 'SC-Columbia', status: 'Sold', runCount: 2, reserve: 400, highBid: 1000, salePrice: 1000, copartCharges: 100, towCost: 210, towMiles: 70, towSource: 'location', sold: true, net: 690, vehicle: { id: 'car-1', vin: '1HGCM82633A004352', purchasePrice: 250 }, saleVersusCost: 750 }] };
    else if (path === '/api/reports/true-profit') response = { from: '2026-12-14', to: '2026-12-14', days: [{ ...closeout }], totals: { junkyardSales: 200, customers: 4, averageSpentPerCustomer: 50, copartNet: 690, copartSoldCount: 1, millPayments: 500, millSettlementCount: 1, scalePayouts: closeout.scalePayouts, moneyIn: 1390, moneyOut: 140, profit: 1250, daysWithJunkyardEntry: 1 } };
    await route.fulfill({ json: response });
  });
}

test('a manager saves end of day, reviews Copart, and sees true profit', async ({ page }) => {
  await mockYard(page);
  await page.goto('/operations');
  const loaded = page.waitForResponse((response) => response.url().includes('/api/end-of-day/') && response.request().method() === 'GET');
  await page.getByRole('button', { name: 'End of Day' }).click();
  await loaded;
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'End of Day' })).toBeVisible();
  await dialog.getByLabel('Total junkyard sales ($)').fill('200');
  await dialog.getByLabel('Customers in the junkyard').fill('4');
  await dialog.getByLabel('Notes (optional)').fill('gate was busy');
  await dialog.getByRole('button', { name: 'Save end of day' }).click();
  await expect(dialog.getByText('Profit for the day')).toBeVisible();
  await expect(dialog.getByText('$1,250.00')).toBeVisible();
  await expect(dialog.getByText('Ada Manager')).toBeVisible();
  await page.goto('/copart');
  await expect(page.getByRole('heading', { name: 'Copart' })).toBeVisible();
  await expect(page.getByText('41234567')).toBeVisible();
  await expect(page.getByText('No VIN match')).toHaveCount(0);
  await page.goto('/analytics?section=reports');
  await expect(page.getByRole('heading', { name: 'True profit' })).toBeVisible();
  await expect(page.getByText('$1,250.00').first()).toBeVisible();
  await expect(page.getByText('Not entered')).toHaveCount(0);
});

test('a yard employee cannot open Copart', async ({ page }) => {
  await mockYard(page, 'yard_employee');
  await page.goto('/copart');
  await expect(page.getByRole('heading', { name: 'No access to Copart' })).toBeVisible();
  await page.goto('/operations');
  await expect(page.getByRole('heading', { name: 'No access to Operations' })).toBeVisible();
});
