import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { extractLicenseFromBarcodeText, extractLicenseFromUpload, licenseScanLogSafe } from './licenseExtract';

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
});
