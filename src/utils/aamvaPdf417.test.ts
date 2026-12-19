import { describe, expect, it } from 'vitest';
import { aamvaToLicenseReadResult, looksLikeAamvaBarcode, parseAamvaPdf417 } from './aamvaPdf417';

const sc = `@
\u001e\rANSI 636005080002DL00410288ZA03290015DLDAQ123456789
DCSDOE
DACJOHN
DADMICHAEL
DBB01021980
DBA01022030
DAG123 MAIN ST
DAICOLUMBIA
DAJSC
DAK292011234
DCGUSA
`;

const nc = `@
\u001e\rANSI 636004080002DL00410288NC00410288DLDAQ000123456789
DCSNGUYEN
DACMAI
DADLINH
DBB03151988
DBA03152030
DAG88 OAK AVE
DAIRALEIGH
DAJNC
DAK27601
DCGUSA
`;

describe('AAMVA PDF417 parsing', () => {
  it('reads a South Carolina license including ZIP+4, DOB, and expiration', () => {
    expect(parseAamvaPdf417(sc)).toMatchObject({
      fullName: 'JOHN MICHAEL DOE', firstName: 'JOHN', middleName: 'MICHAEL', lastName: 'DOE',
      idNumber: '123456789', idState: 'SC', street: '123 MAIN ST', city: 'COLUMBIA', state: 'SC',
      zip: '29201-1234', address: '123 MAIN ST, COLUMBIA SC 29201-1234', dob: '01/02/1980', expDate: '01/02/2030',
      idType: 'Driver License', source: 'barcode',
    });
  });

  it('reads a North Carolina license and 5-digit ZIP', () => {
    expect(parseAamvaPdf417(nc)).toMatchObject({
      fullName: 'MAI LINH NGUYEN', idNumber: '000123456789', idState: 'NC',
      address: '88 OAK AVE, RALEIGH NC 27601', dob: '03/15/1988', expDate: '03/15/2030',
    });
  });

  it('accepts older DAA/DAB names, missing optional fields, and concatenated scanner dumps', () => {
    const older = 'ANSI 636055090001DLDAQD12345678DAADOE,JANE,Q DAG9 PINE RD DAIMACON DAJGA DAK312011111 DBB19851231';
    expect(looksLikeAamvaBarcode(older)).toBe(true);
    expect(parseAamvaPdf417(older)).toMatchObject({
      fullName: 'JANE Q DOE', lastName: 'DOE', idNumber: 'D12345678', idState: 'GA',
      address: '9 PINE RD, MACON GA 31201-1111', dob: '12/31/1985',
    });
    const partial = parseAamvaPdf417('@\nANSI 636005080002DLDAQ55555\nDCSLEE\nDACPAT\n');
    expect(partial).toMatchObject({ fullName: 'PAT LEE', idNumber: '55555', idState: 'SC', address: '' });
    expect(aamvaToLicenseReadResult(partial!)).toMatchObject({ status: 'PARTIAL', missingFields: ['Address'] });
  });

  it('maps the issuer IIN when DAJ is missing and ignores non-AAMVA text', () => {
    const noState = '@\nANSI 636004080002DLDAQNC998877\nDCSRAY\nDACLEE\nDAG1 ELM ST\nDAIDURHAM\nDAK27701\n';
    expect(parseAamvaPdf417(noState)).toMatchObject({ idState: 'NC', address: '1 ELM ST, DURHAM NC 27701' });
    expect(parseAamvaPdf417('DL 123456789 NAME JANE DOE')).toBeNull();
    expect(parseAamvaPdf417('')).toBeNull();
  });

  it('treats an ID subfile as a state ID and keeps weird truncated values from crashing', () => {
    const stateId = '@\nANSI 636005080002ID00410288ZA03290015IDDAQID9988\nDCSCOLE\nDACAVERY\nDBB13\nDAG\nDAJSC\n';
    expect(parseAamvaPdf417(stateId)).toMatchObject({ idType: 'State ID', idNumber: 'ID9988', fullName: 'AVERY COLE', dob: undefined, street: '' });
  });
});
