import { describe, expect, it } from 'vitest';
import { parseLicenseBarcodeText } from './licenseScanService';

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
