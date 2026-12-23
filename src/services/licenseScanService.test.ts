import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseLicenseBarcodeText, scanLicenseImage } from './licenseScanService';

vi.mock('./mediaService', () => ({
  compressLicenseImage: async (source: string) => source,
}));
vi.mock('@/utils/pdf417Decode', () => ({
  decodePdf417FromImageSource: async () => null,
}));
vi.mock('./aiVisionService', () => ({
  analyzeDriverLicenseImage: vi.fn(async () => ({
    fullName: '', idNumber: '', idState: '', idType: 'Driver License', address: '',
    confidence: 0, extractedRawText: '', fieldsExtractedCount: 0, status: 'UNREADABLE', missingFields: [],
  })),
}));

describe('license scan barcode text', () => {
  it('turns a keyboard-wedge AAMVA dump into seller fields', () => {
    const result = parseLicenseBarcodeText(`@
\u001e\rANSI 636004080002DL00410288DLDAQNC555000111
DCSNGUYEN
DACMAI
DAG88 OAK AVE
DAIRALEIGH
DAJNC
DAK27601
DBB03151988
`);
    expect(result).toMatchObject({
      source: 'barcode', fullName: 'MAI NGUYEN', idNumber: 'NC555000111', idState: 'NC',
      address: '88 OAK AVE, RALEIGH NC 27601', dob: '03/15/1988', status: 'READ',
    });
    expect(result?.extractedRawText).toBe('');
  });
});

describe('fast front-of-ID scan path', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it('uses the server read first and skips browser OCR when name and ID number are present', async () => {
    const { analyzeDriverLicenseImage } = await import('./aiVisionService');
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      json: async () => ({
        fullName: 'JOHN DOE', idNumber: 'D12345678', idState: 'GA', idType: 'Driver License', address: '',
        confidence: 90, extractedRawText: '', fieldsExtractedCount: 3, status: 'PARTIAL',
        missingFields: ['Address'], source: 'vision-api',
      }),
    })));
    const result = await scanLicenseImage('data:image/jpeg;base64,abc');
    expect(result).toMatchObject({ fullName: 'JOHN DOE', idNumber: 'D12345678', source: 'vision-api' });
    expect(analyzeDriverLicenseImage).not.toHaveBeenCalled();
    expect(fetch).toHaveBeenCalledWith('/api/vision/license', expect.objectContaining({ method: 'POST' }));
  });

  it('falls back to browser OCR only when the server read is unavailable', async () => {
    const { analyzeDriverLicenseImage } = await import('./aiVisionService');
    vi.mocked(analyzeDriverLicenseImage).mockResolvedValueOnce({
      fullName: 'JANE DOE', idNumber: 'Z999', idState: 'SC', idType: 'Driver License', address: '1 MAIN',
      confidence: 80, extractedRawText: '', fieldsExtractedCount: 4, status: 'READ', missingFields: [],
    });
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline'); }));
    const result = await scanLicenseImage('data:image/jpeg;base64,abc');
    expect(analyzeDriverLicenseImage).toHaveBeenCalled();
    expect(result).toMatchObject({ fullName: 'JANE DOE', idNumber: 'Z999', source: 'ocr' });
  });
});
