import { afterEach, describe, expect, it, vi } from 'vitest';
import { mergeLicenseFields } from '@/utils/licenseAutofill';
import {
  getLicensePhotoScan,
  resetLicensePhotoScans,
  startLicensePhotoScan,
  subscribeLicensePhotoScan,
} from './licenseScanSession';

const scanLicenseImage = vi.fn();
vi.mock('./licenseScanService', () => ({
  scanLicenseImage: (...args: unknown[]) => scanLicenseImage(...args),
  scanLicenseFile: vi.fn(),
}));

describe('background license photo scan session', () => {
  afterEach(() => {
    resetLicensePhotoScans();
    scanLicenseImage.mockReset();
  });

  it('keeps reading after the studio unsubscribes and fills empty fields without overwriting typed values', async () => {
    let resolveScan: (value: unknown) => void = () => {};
    scanLicenseImage.mockImplementation(() => new Promise(resolve => { resolveScan = resolve; }));
    const imageUrl = 'data:image/jpeg;base64,front-id';
    const seen: string[] = [];
    const stop = subscribeLicensePhotoScan(imageUrl, state => { seen.push(state.phase); });
    expect(getLicensePhotoScan(imageUrl)?.phase).toBe('reading');
    stop();
    resolveScan({
      fullName: 'JOHN DOE', idNumber: 'D12345678', idState: 'GA', idType: 'Driver License',
      address: '123 MAIN ST', confidence: 90, extractedRawText: '', fieldsExtractedCount: 4,
      status: 'READ', missingFields: [], source: 'vision-api',
    });
    await startLicensePhotoScan(imageUrl);
    expect(getLicensePhotoScan(imageUrl)?.phase).toBe('filled');
    const merged = mergeLicenseFields(
      { fullName: 'Typed Seller', address: '', idNumber: '', idState: '', idType: '' },
      getLicensePhotoScan(imageUrl)!.result!,
    );
    expect(merged.next.fullName).toBe('Typed Seller');
    expect(merged.next.idNumber).toBe('D12345678');
    expect(merged.preserved).toContain('fullName');
    expect(scanLicenseImage).toHaveBeenCalledTimes(1);
    expect(seen[0]).toBe('reading');
  });

  it('reuses an in-flight scan instead of starting a duplicate read', async () => {
    scanLicenseImage.mockResolvedValue({
      fullName: 'JOHN DOE', idNumber: 'D1', idState: 'GA', idType: 'Driver License', address: '',
      confidence: 90, extractedRawText: '', fieldsExtractedCount: 3, status: 'PARTIAL', missingFields: ['Address'], source: 'ocr',
    });
    const imageUrl = 'data:image/jpeg;base64,same';
    await Promise.all([startLicensePhotoScan(imageUrl), startLicensePhotoScan(imageUrl)]);
    expect(scanLicenseImage).toHaveBeenCalledTimes(1);
  });
});
