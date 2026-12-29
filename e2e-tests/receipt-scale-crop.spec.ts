import { test, expect } from '@playwright/test';
import { gunzipSync } from 'node:zlib';

function printHtmlFromPayload(payload: { html?: string; htmlGzipBase64?: string }) {
  if (payload.html) return payload.html;
  if (payload.htmlGzipBase64) return gunzipSync(Buffer.from(payload.htmlGzipBase64, 'base64')).toString('utf8');
  throw new Error('Print payload did not include HTML');
}

const uploads = {
  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
  person: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2',
  vehicle: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3',
  plate: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4',
  load: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5',
} as const;

test('Receipts zoom H-Shed scale photos and leave ID photos uncropped', async ({ page }, testInfo) => {
  test.setTimeout(60000);
  const user = { id: 'crop-test', fullName: 'Crop Tester', username: 'crop-test', role: 'admin', status: 'approved' };
  const ticket = {
    id: 'CROP-TEST', createdAt: '2026-01-03T12:00:00Z', ticketType: 'SCRAP_METAL',
    customerName: 'Crop Test Seller', payoutMethod: 'Cash', status: 'COMPLETED',
    grossTotal: 10, totalDeductions: 0, finalPayout: 10,
    scrapLines: [{
      id: 'line-1', loadNumber: 1, metalName: 'Prepared scrap', metalCategory: 'Prepared scrap',
      grossWeight: 1000, tareWeight: 900, netWeight: 100, billableWeight: 100,
      deductionPercent: 0, deductionLbs: 0, ratePerLb: 0.1, lineTotal: 10,
    }],
    complianceCaptures: {
      idPhotoUrl: `/api/uploads/${uploads.id}`,
      personPhotoUrl: `/api/uploads/${uploads.person}`,
      vehiclePhotoUrl: `/api/uploads/${uploads.vehicle}`,
      licensePlatePhotoUrl: `/api/uploads/${uploads.plate}`,
      loadPhotoUrl: `/api/uploads/${uploads.load}`,
    },
  };

  const shedJpeg = await page.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 1920;
    canvas.height = 1080;
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#00ffff';
    context.fillRect(0, 0, 1920, 1080);
    context.fillStyle = '#ff00aa';
    context.fillRect(Math.round(1920 * 0.33), Math.round(1080 * 0.13), Math.round(1920 * 0.40), Math.round(1080 * 0.38));
    context.fillStyle = '#111111';
    context.fillRect(860, 220, 220, 90);
    return canvas.toDataURL('image/jpeg', 0.92);
  });
  const shedBytes = Buffer.from(shedJpeg.split(',')[1], 'base64');
  const idSvg = '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="50"><rect width="80" height="50" fill="#22c55e"/></svg>';

  let printedHtml = '';
  await page.addInitScript(() => localStorage.setItem('mahaffeys_print_defaults', JSON.stringify({ standardPrinterId: 'test-printer' })));
  await page.route('**/api/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path.startsWith('/api/uploads/')) {
      const id = path.split('/').pop();
      const shed = id === uploads.vehicle || id === uploads.load;
      await route.fulfill({
        contentType: shed ? 'image/jpeg' : 'image/svg+xml',
        headers: {
          'X-Upload-Filename': shed ? 'shed-bridge-h-shed.jpg' : `${id}.jpg`,
          'Content-Disposition': `inline; filename="${shed ? 'shed-bridge-h-shed.jpg' : `${id}.jpg`}"`,
        },
        body: shed ? shedBytes : idSvg,
      });
      return;
    }
    let response: unknown = { ok: true };
    if (path === '/api/auth/status') response = { user, hasAdmin: true };
    else if (path === '/api/users') response = { users: [user] };
    else if (path === '/api/state') response = { state: { mahaffeys_tickets: [ticket] } };
    else if (path === '/api/printers') response = [{ id: 'test-printer', name: 'Test Printer', host: '192.168.1.251', kind: 'standard' }];
    else if (path === '/api/printers/test-printer/print') {
      printedHtml = printHtmlFromPayload(route.request().postDataJSON());
      response = { queued: true, printer: 'Test Printer' };
    }
    await route.fulfill({ json: response });
  });

  await page.goto('/tickets');
  await page.getByRole('button', { name: 'Receipt', exact: true }).click();
  const receipt = page.getByRole('dialog');
  await expect(receipt.getByRole('img', { name: 'ID SCAN', exact: true }).first()).toHaveAttribute('src', `/api/uploads/${uploads.id}`);
  await expect(receipt.getByRole('img', { name: 'VEHICLE', exact: true }).first()).toHaveAttribute('src', /^data:image\/jpeg/);
  await expect(receipt.getByRole('img', { name: 'CARGO LOAD', exact: true }).first()).toHaveAttribute('src', /^data:image\/jpeg/);
  await expect(receipt.getByRole('img', { name: 'VEHICLE', exact: true }).first()).toHaveAttribute('data-print-src', `/api/uploads/${uploads.vehicle}`);

  const previewSample = await receipt.getByRole('img', { name: 'VEHICLE', exact: true }).first().evaluate(async (element) => {
    const image = element as HTMLImageElement;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext('2d')!;
    context.drawImage(image, 0, 0);
    const pixel = context.getImageData(Math.floor(canvas.width / 2), Math.floor(canvas.height / 2), 1, 1).data;
    return { width: image.naturalWidth, height: image.naturalHeight, pixel: Array.from(pixel) };
  });
  expect(previewSample.width).toBeGreaterThan(200);
  expect(previewSample.pixel[0]).toBeGreaterThan(180);
  expect(previewSample.pixel[2]).toBeGreaterThan(80);
  expect(previewSample.pixel[1]).toBeLessThan(80);

  await receipt.screenshot({ path: testInfo.outputPath('receipt-scale-crop.png') });
  await page.screenshot({ path: '/opt/cursor/artifacts/receipt-scale-photo-zoom.png', fullPage: false });

  await receipt.getByRole('button', { name: 'Print direct', exact: true }).click();
  await expect(page.getByText('Sent to Test Printer', { exact: true })).toBeVisible();
  const printed = await page.evaluate(async html => {
    const document = new DOMParser().parseFromString(html, 'text/html');
    return Promise.all(Array.from(document.querySelectorAll('img')).map(async element => {
      const image = new Image();
      image.src = element.src;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      const context = canvas.getContext('2d')!;
      context.drawImage(image, 0, 0);
      const pixel = context.getImageData(Math.floor(canvas.width / 2), Math.floor(canvas.height / 2), 1, 1).data;
      return { alt: element.alt, width: image.naturalWidth, height: image.naturalHeight, pixel: Array.from(pixel) };
    }));
  }, printedHtml);

  const vehiclePrint = printed.filter(image => image.alt === 'VEHICLE');
  const loadPrint = printed.filter(image => image.alt === 'CARGO LOAD');
  const idPrint = printed.filter(image => image.alt === 'ID SCAN');
  expect(vehiclePrint).toHaveLength(2);
  expect(loadPrint).toHaveLength(2);
  for (const image of [...vehiclePrint, ...loadPrint]) {
    expect(image.pixel[0]).toBeGreaterThan(180);
    expect(image.pixel[1]).toBeLessThan(80);
  }
  for (const image of idPrint) {
    expect(image.width).toBe(80);
    expect(image.height).toBe(50);
  }
});
