import { describe, expect, it } from 'vitest';
import { licenseAutofillSummary, mergeLicenseFields } from './licenseAutofill';

describe('license form autofill', () => {
  it('fills empty seller fields and leaves typed values in place', () => {
    const result = mergeLicenseFields(
      { fullName: 'Typed Seller', address: '', idNumber: '', idState: '', idType: '' },
      { fullName: 'JOHN DOE', address: '123 MAIN ST, COLUMBIA SC 29201', idNumber: '123456789', idState: 'sc', idType: 'Driver License' },
    );
    expect(result.next).toMatchObject({
      fullName: 'Typed Seller', address: '123 MAIN ST, COLUMBIA SC 29201', idNumber: '123456789', idState: 'SC', idType: 'Driver License',
    });
    expect(result.filled).toEqual(['address', 'idNumber', 'idState', 'idType']);
    expect(result.preserved).toEqual(['fullName']);
  });

  it('overwrites only when staff choose Apply extracted info', () => {
    const extracted = { fullName: 'JOHN DOE', address: 'NEW ADDRESS', idNumber: '999', idState: 'NC', idType: 'Driver License' };
    expect(mergeLicenseFields({ fullName: 'Old', address: 'Old addr', idNumber: '111', idState: 'GA', idType: 'Driver License' }, extracted, true).next)
      .toMatchObject(extracted);
  });

  it('summarizes barcode vs OCR fills without blocking incomplete reads', () => {
    expect(licenseAutofillSummary({ source: 'barcode', filled: ['fullName', 'idNumber'], preserved: ['address'], status: 'READ' }))
      .toContain('barcode');
    expect(licenseAutofillSummary({ source: 'ocr', filled: [], preserved: [], status: 'UNREADABLE' }))
      .toContain('manually');
  });
});
