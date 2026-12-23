import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { extractLicenseFromBarcodeText, extractLicenseFromUpload, licenseReadIsUsable, licenseScanLogSafe, licenseVisionReasoningEffort, licenseVisionRequestBody } from './licenseExtract';

const fixture = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'fixtures/sc-aamva-pdf417.png'));

describe('server license extraction', () => {
  it('parses raw AAMVA scanner input without a cloud vision key', async () => {
    const previous = { key: process.env.NITRO_VISION_API_KEY, openai: process.env.OPENAI_API_KEY, xai: process.env.XAI_API_KEY };
    delete process.env.NITRO_VISION_API_KEY;
    delete process.env.OPENAI_API_KEY;
    delete process.env.XAI_API_KEY;
    try {
      const result = await extractLicenseFromBarcodeText(`@
\u001e\rANSI 636005080002DL00410288ZA03290015DLDAQ123456789
DCSDOE
DACJOHN
DADMICHAEL
DBB01021980
DAG123 MAIN ST
DAICOLUMBIA
DAJSC
DAK29201
`);
      expect(result).toMatchObject({ source: 'barcode', idNumber: '123456789', idState: 'SC', fullName: 'JOHN MICHAEL DOE', status: 'READ' });
      expect(JSON.stringify(licenseScanLogSafe(result))).not.toMatch(/123456789|JOHN|MAIN ST|1980/);
    } finally {
      if (previous.key) process.env.NITRO_VISION_API_KEY = previous.key;
      if (previous.openai) process.env.OPENAI_API_KEY = previous.openai;
      if (previous.xai) process.env.XAI_API_KEY = previous.xai;
    }
  });

  it('decodes a back-of-ID barcode image locally when no vision API key is set', async () => {
    const previous = process.env.NITRO_VISION_API_KEY;
    delete process.env.NITRO_VISION_API_KEY;
    delete process.env.OPENAI_API_KEY;
    delete process.env.XAI_API_KEY;
    try {
      const result = await extractLicenseFromUpload({ bytes: fixture, fileName: 'sc-id.png', contentType: 'image/png' });
      expect(result.source).toBe('barcode');
      expect(result).toMatchObject({ idState: 'SC', idNumber: '123456789', fullName: 'JOHN MICHAEL DOE' });
      expect(result.address).toContain('COLUMBIA');
      expect(result.previewDataUrl).toBeUndefined();
    } finally {
      if (previous) process.env.NITRO_VISION_API_KEY = previous;
    }
  });

  it('treats name plus ID number as usable even when address is missing', () => {
    expect(licenseReadIsUsable({ fullName: 'JOHN DOE', idNumber: 'D123', status: 'PARTIAL' } as never)).toBe(true);
    expect(licenseReadIsUsable({ fullName: 'JOHN DOE', idNumber: '', status: 'PARTIAL' } as never)).toBe(false);
  });

  it('asks grok-4.7 for low reasoning and never sends none', () => {
    const previous = {
      key: process.env.NITRO_VISION_API_KEY,
      xai: process.env.XAI_API_KEY,
      openai: process.env.OPENAI_API_KEY,
      model: process.env.NITRO_VISION_MODEL,
      xaiModel: process.env.XAI_VISION_MODEL,
    };
    delete process.env.NITRO_VISION_API_KEY;
    delete process.env.NITRO_VISION_MODEL;
    delete process.env.XAI_VISION_MODEL;
    delete process.env.OPENAI_API_KEY;
    process.env.XAI_API_KEY = 'xai-test-key';
    try {
      expect(licenseVisionReasoningEffort()).toBe('low');
      const body = licenseVisionRequestBody(Buffer.from('abc'), 'image/jpeg') as { reasoning_effort?: string; model: string };
      expect(body.model).toBe('grok-4.7');
      expect(body.reasoning_effort).toBe('low');
      expect(JSON.stringify(body)).not.toContain('"none"');
    } finally {
      if (previous.key) process.env.NITRO_VISION_API_KEY = previous.key; else delete process.env.NITRO_VISION_API_KEY;
      if (previous.xai) process.env.XAI_API_KEY = previous.xai; else delete process.env.XAI_API_KEY;
      if (previous.openai) process.env.OPENAI_API_KEY = previous.openai; else delete process.env.OPENAI_API_KEY;
      if (previous.model) process.env.NITRO_VISION_MODEL = previous.model; else delete process.env.NITRO_VISION_MODEL;
      if (previous.xaiModel) process.env.XAI_VISION_MODEL = previous.xaiModel; else delete process.env.XAI_VISION_MODEL;
    }
  });

  it('stops after a usable vision read and does not call the OCR worker', async () => {
    const previous = {
      key: process.env.NITRO_VISION_API_KEY,
      xai: process.env.XAI_API_KEY,
      openai: process.env.OPENAI_API_KEY,
    };
    delete process.env.NITRO_VISION_API_KEY;
    delete process.env.OPENAI_API_KEY;
    process.env.XAI_API_KEY = 'xai-test-key';
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/chat/completions')) {
        return {
          ok: true,
          json: async () => ({ choices: [{ message: { content: JSON.stringify({ fullName: 'JOHN DOE', idNumber: 'D12345678', idState: 'GA', address: '' }) } }] }),
        };
      }
      throw new Error(`unexpected fetch ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);
    try {
      const { createCanvas } = await import('@napi-rs/canvas');
      const canvas = createCanvas(320, 200);
      const context = canvas.getContext('2d');
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, 320, 200);
      const front = canvas.toBuffer('image/png');
      const result = await extractLicenseFromUpload({ bytes: front, fileName: 'front.png', contentType: 'image/png' });
      expect(result).toMatchObject({ fullName: 'JOHN DOE', idNumber: 'D12345678', source: 'vision-api' });
      expect(fetchMock.mock.calls.some(call => String(call[0]).includes('/analyze'))).toBe(false);
    } finally {
      vi.unstubAllGlobals();
      if (previous.key) process.env.NITRO_VISION_API_KEY = previous.key; else delete process.env.NITRO_VISION_API_KEY;
      if (previous.xai) process.env.XAI_API_KEY = previous.xai; else delete process.env.XAI_API_KEY;
      if (previous.openai) process.env.OPENAI_API_KEY = previous.openai; else delete process.env.OPENAI_API_KEY;
    }
  });
});
