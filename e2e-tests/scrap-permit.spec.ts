import { ownershipFixture, queueEnvelope } from './fixtures/intake-api';
import { test, expect } from '@playwright/test';
import { evaluateBuyingPaymentRules } from '../src/utils/buyingPaymentRules';
import { mockLicenseOcr } from './fixtures/license-ocr';

test.beforeEach(async ({ page }) => { await mockLicenseOcr(page); });

const permitSvg = '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="80"><rect width="120" height="80" fill="#b45309"/></svg>';
const idSvg = '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="80"><rect width="120" height="80" fill="#2563eb"/></svg>';

test('Optional scrap permit can be skipped and intake still saves', async ({ page }) => {
  test.setTimeout(60_000);
  const user = { id: 'permit-operator', fullName: 'Permit Operator', username: 'permit-operator', role: 'scale_operator', status: 'approved' };
  const customer = { id: 'permit-seller', fullName: 'Permit Seller', phone: '5551234567', idType: 'Driver License', idNumber: 'PERMIT-123', idState: 'SC', address: '123 Test Road', isCommercial: false, idPhotoUrl: '/api/uploads/seller-id' };
  let savedTicket: any = null;
  const ownership = ownershipFixture(user);
  await page.route('**/api/**', async route => {
    if (await ownership(route)) return;
    const path = new URL(route.request().url()).pathname;
    let response: unknown = { ok: true };
    if (path === '/api/auth/status') response = { user, hasAdmin: true };
    else if (path === '/api/state') response = { state: { mahaffeys_tickets: savedTicket ? [savedTicket] : [], mahaffeys_settings: { operatorName: user.fullName, scales: [] } } };
    else if (path.endsWith('/history')) response = { previousTicket: null, lastVehicle: null, commonMaterials: [], historyCount: 0 };
    else if (path === '/api/customers/lookup') response = { customers: [customer] };
    else if (path === '/api/customers') response = { customers: [customer], page: 1, pageSize: 20, total: 1, totalPages: 1 };
    else if (path === '/api/customers/permit-seller') response = customer;
    else if (path === '/api/uploads/seller-id') {
      await route.fulfill({ contentType: 'image/svg+xml', body: idSvg });
      return;
    } else if (path === '/api/adc/cameras') response = { status: 'NEEDS_LOGIN', cameras: [] };
    else if (path === '/api/printers') response = [];
    else if (path === '/api/scale/status') response = { connected: false, weight: 0, unit: 'LBS', isStable: false, isZero: true, registry: [] };
    else if (path === '/api/scrap-buying/requirements') response = { revision: 1, requirePhotos: false, requirePhone: false, requireAddress: false, requireSellerId: false, requireVehiclePlate: false, requireExplicitReview: false };
    else if (path === '/api/scrap-buying/queue') response = queueEnvelope(savedTicket ? [savedTicket] : []);
    else if (path === '/api/scrap-buying/eligibility') response = evaluateBuyingPaymentRules(savedTicket);
    else if (path === '/api/scrap-buying/commands') {
      const command = route.request().postDataJSON();
      if (command.action === 'ADOPT') {
        await route.fulfill({ json: savedTicket });
        return;
      }
      if (command.action === 'UPDATE_SELLER') {
        savedTicket = { ...savedTicket, complianceCaptures: command.seller.captures, buying: { ...savedTicket.buying, revision: savedTicket.buying.revision + 1 } };
        await route.fulfill({ json: savedTicket });
        return;
      }
      expect(command.action).toBe('CREATE');
      expect(command.sellerProfile.input.scrapPermitPhotoUrl).toBeFalsy();
      savedTicket = { ...command.ticket, customerId: customer.id, buying: { version: 1, revision: 1, stage: 'DRAFT' } };
      response = savedTicket;
    }
    await route.fulfill({ json: response });
  });
  await page.addInitScript(() => { indexedDB.deleteDatabase('mahaffeys-intake-drafts'); });
  await page.goto('/intake');
  await page.getByText('New scrap load', { exact: true }).click();
  await page.getByRole('button', { name: /Permit Seller/ }).click();
  await expect(page.getByRole('img', { name: 'ID / License', exact: true })).toHaveAttribute('src', '/api/uploads/seller-id');
  await expect(page.getByText('OPTIONAL', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Continue to Scale', exact: true }).click();
  await expect(page.getByText('Seller attached to this load', { exact: true })).toBeVisible();
  await expect.poll(() => savedTicket?.complianceCaptures?.idPhotoUrl).toBe('/api/uploads/seller-id');
  expect(savedTicket.complianceCaptures?.scrapPermitPhotoUrl).toBeFalsy();
});

test('A captured scrap permit is saved with the seller and shown on the next intake', async ({ page }) => {
  test.setTimeout(60_000);
  const user = { id: 'permit-operator', fullName: 'Permit Operator', username: 'permit-operator', role: 'scale_operator', status: 'approved' };
  let customer: any = { id: 'permit-seller', fullName: 'Permit Seller', phone: '5551234567', idType: 'Driver License', idNumber: 'PERMIT-123', idState: 'SC', address: '123 Test Road', isCommercial: false, idPhotoUrl: '/api/uploads/seller-id' };
  let savedTicket: any = null;
  const ownership = ownershipFixture(user);
  await page.route('**/api/**', async route => {
    if (await ownership(route)) return;
    const path = new URL(route.request().url()).pathname;
    let response: unknown = { ok: true };
    if (path === '/api/auth/status') response = { user, hasAdmin: true };
    else if (path === '/api/state') response = { state: { mahaffeys_tickets: savedTicket ? [savedTicket] : [], mahaffeys_settings: { operatorName: user.fullName, scales: [] } } };
    else if (path.endsWith('/history')) response = { previousTicket: null, lastVehicle: null, commonMaterials: [], historyCount: 0 };
    else if (path === '/api/customers/lookup') response = { customers: [customer] };
    else if (path === '/api/customers') response = { customers: [customer], page: 1, pageSize: 20, total: 1, totalPages: 1 };
    else if (path === '/api/customers/permit-seller') response = customer;
    else if (path === '/api/uploads' && route.request().method() === 'POST') response = { id: 'seller-permit', url: '/api/uploads/seller-permit' };
    else if (path === '/api/uploads/seller-id') {
      await route.fulfill({ contentType: 'image/svg+xml', body: idSvg });
      return;
    } else if (path === '/api/uploads/seller-permit') {
      await route.fulfill({ contentType: 'image/svg+xml', body: permitSvg });
      return;
    } else if (path === '/api/adc/cameras') response = { status: 'NEEDS_LOGIN', cameras: [] };
    else if (path === '/api/printers') response = [];
    else if (path === '/api/scale/status') response = { connected: false, weight: 0, unit: 'LBS', isStable: false, isZero: true, registry: [] };
    else if (path === '/api/scrap-buying/requirements') response = { revision: 1, requirePhotos: false, requirePhone: false, requireAddress: false, requireSellerId: false, requireVehiclePlate: false, requireExplicitReview: false };
    else if (path === '/api/scrap-buying/queue') response = queueEnvelope(savedTicket ? [savedTicket] : []);
    else if (path === '/api/scrap-buying/eligibility') response = evaluateBuyingPaymentRules(savedTicket);
    else if (path === '/api/scrap-buying/commands') {
      const command = route.request().postDataJSON();
      if (command.action === 'ADOPT') {
        await route.fulfill({ json: savedTicket });
        return;
      }
      if (command.action === 'UPDATE_SELLER') {
        savedTicket = { ...savedTicket, customerPhone: command.seller.phone, customerAddress: command.seller.address, customerIdNumber: command.seller.idNumber, vehicleLicensePlate: command.seller.plate, complianceCaptures: command.seller.captures, buying: { ...savedTicket.buying, revision: savedTicket.buying.revision + 1 } };
        await route.fulfill({ json: savedTicket });
        return;
      }
      expect(command.action).toBe('CREATE');
      customer = { ...customer, ...command.sellerProfile.input };
      savedTicket = { ...command.ticket, customerId: customer.id, buying: { version: 1, revision: 1, stage: 'DRAFT' } };
      response = savedTicket;
    }
    await route.fulfill({ json: response });
  });
  await page.addInitScript(() => { indexedDB.deleteDatabase('mahaffeys-intake-drafts'); });
  await page.goto('/intake');
  await page.getByText('New scrap load', { exact: true }).click();
  await page.getByRole('button', { name: /Permit Seller/ }).click();
  await page.getByRole('button', { name: 'Open Photo Compliance Studio', exact: true }).click();
  const studio = page.getByRole('dialog');
  await studio.getByRole('tab', { name: 'Permit', exact: true }).click();
  await studio.getByRole('button', { name: 'Upload Image or PDF', exact: true }).click();
  await studio.getByTestId('compliance-photo-upload').setInputFiles({ name: 'scrap-permit.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(permitSvg) });
  await expect(studio.getByRole('img', { name: 'Scrap permit', exact: true })).toBeVisible();
  await studio.getByRole('button', { name: 'Save Suite & Transfer to Intake', exact: true }).click();
  await expect(studio).not.toBeVisible();
  await expect(page.getByRole('img', { name: 'Scrap Permit', exact: true })).toHaveAttribute('src', '/api/uploads/seller-permit');
  await page.getByRole('button', { name: 'Continue to Scale', exact: true }).click();
  await expect(page.getByText('Customer profile updated', { exact: true })).toBeVisible();
  await expect.poll(() => savedTicket?.complianceCaptures?.scrapPermitPhotoUrl).toBe('/api/uploads/seller-permit');
  expect(customer.scrapPermitPhotoUrl).toBe('/api/uploads/seller-permit');
  await expect(page.getByRole('img', { name: 'Scrap permit', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Start another scrap load', exact: true }).click();
  await page.getByRole('button', { name: /Permit Seller/ }).click();
  await expect(page.getByRole('img', { name: 'Scrap Permit', exact: true })).toHaveAttribute('src', '/api/uploads/seller-permit');
});

test('Car intake shows an optional scrap permit beside the seller ID', async ({ page }) => {
  const user = { id: 'car-permit-test', fullName: 'Car Permit Operator', role: 'admin', status: 'approved' };
  const customers = [
    { id: 'first-seller', fullName: 'First Seller', idNumber: 'FIRST-ID', idState: 'SC', phone: '111', address: 'First address', idPhotoUrl: '/api/uploads/first-id', scrapPermitPhotoUrl: '/api/uploads/first-permit' },
  ];
  await page.route('**/api/**', async route => {
    const path = new URL(route.request().url()).pathname;
    let response: unknown = { ok: true };
    if (path === '/api/auth/status') response = { user, hasAdmin: true };
    else if (path === '/api/users') response = { users: [user] };
    else if (path === '/api/state') response = { state: { mahaffeys_tickets: [] } };
    else if (path.endsWith('/history')) response = { previousTicket: null, lastVehicle: null, commonMaterials: [], historyCount: 0 };
    else if (path === '/api/customers/lookup') response = { customers };
    else if (path === '/api/customers') response = { customers, page: 1, pageSize: 20, total: 1, totalPages: 1 };
    else if (path === '/api/printers') response = [];
    else if (path === '/api/uploads/first-id' || path === '/api/uploads/first-permit') {
      await route.fulfill({ contentType: 'image/svg+xml', body: path.endsWith('permit') ? permitSvg : idSvg });
      return;
    }
    await route.fulfill({ json: response });
  });
  await page.goto('/intake');
  await page.getByText('New vehicle', { exact: true }).click();
  await page.getByRole('button', { name: /First Seller/ }).click();
  await expect(page.getByRole('img', { name: 'Seller ID', exact: true })).toBeVisible();
  await expect(page.getByRole('img', { name: 'Scrap permit', exact: true })).toHaveAttribute('src', '/api/uploads/first-permit');
  await expect(page.getByRole('button', { name: 'Replace scrap permit', exact: true })).toBeVisible();
});
