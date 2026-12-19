import type { DLScanResult } from './complianceUtils';
import type { LicenseReadResult } from './licenseOcr';

export interface AamvaLicenseFields extends DLScanResult {
  firstName: string;
  middleName: string;
  lastName: string;
  street: string;
  street2: string;
  city: string;
  state: string;
  zip: string;
  country: string;
  source: 'barcode';
}

const IIN_STATES: Record<string, string> = {
  '636033': 'AL', '636059': 'AK', '636026': 'AZ', '636021': 'AR', '636014': 'CA', '636020': 'CO',
  '636006': 'CT', '636011': 'DE', '636010': 'FL', '636055': 'GA', '636047': 'HI', '636050': 'ID',
  '636035': 'IL', '636037': 'IN', '636018': 'IA', '636022': 'KS', '636046': 'KY', '636007': 'LA',
  '636041': 'ME', '636003': 'MD', '636002': 'MA', '636032': 'MI', '636038': 'MN', '636051': 'MS',
  '636030': 'MO', '636008': 'MT', '636054': 'NE', '636049': 'NV', '636039': 'NH', '636036': 'NJ',
  '636009': 'NM', '636001': 'NY', '636004': 'NC', '636034': 'ND', '636023': 'OH', '636058': 'OK',
  '636029': 'OR', '636025': 'PA', '636052': 'RI', '636005': 'SC', '636042': 'SD', '636053': 'TN',
  '636015': 'TX', '636040': 'UT', '636024': 'VT', '636000': 'VA', '636045': 'WA', '636061': 'WV',
  '636031': 'WI', '636060': 'WY', '636043': 'DC',
};

const FIELD_CODES = [
  'DCA', 'DCB', 'DCD', 'DBA', 'DCS', 'DAC', 'DAD', 'DBD', 'DBB', 'DBC', 'DAY', 'DAU', 'DAG', 'DAH',
  'DAI', 'DAJ', 'DAK', 'DAQ', 'DCF', 'DCG', 'DDE', 'DDF', 'DDG', 'DAZ', 'DAH', 'DCI', 'DCJ', 'DCK',
  'DBN', 'DBG', 'DBS', 'DCL', 'DCM', 'DCN', 'DCO', 'DCP', 'DCQ', 'DCR', 'DDA', 'DDB', 'DDC', 'DDD',
  'DAW', 'DAX', 'DDH', 'DDI', 'DDJ', 'DDK', 'DDL', 'DAA', 'DAB', 'DAE', 'DAF', 'DAL', 'DAM', 'DAN',
  'DAO', 'DAP', 'DAR', 'DAS', 'DAT', 'DAV', 'DAZ', 'DBE', 'DBF', 'DBH', 'DBI', 'DBJ', 'DBK', 'DBL',
  'DBM', 'DBO', 'DBP', 'DBQ', 'DBR', 'DCH', 'DCT', 'DCU', 'DCE', 'PAA', 'PAB', 'PAC', 'PAD', 'PAE',
  'PAF', 'ZVA',
] as const;

const FIELD_CODE_SET = new Set<string>(FIELD_CODES);

export function looksLikeAamvaBarcode(raw: string): boolean {
  const text = raw.replace(/\0/g, '').trim();
  if (text.length < 20) return false;
  return /ANSI\s*\d{6}/i.test(text) || /AAMVA/i.test(text) || (/^@/.test(text) && /DAQ|DCS|DAC|DBB/.test(text))
    || (/\bDAQ[A-Z0-9]/i.test(text) && /\b(DCS|DAC|DCT|DAA)/i.test(text) && /\b(DBB|DAG|DAJ)/i.test(text));
}

function normalizePayload(raw: string): string {
  return raw.replace(/\0/g, '').replace(/\u001e/g, '\n').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}

function scanCompactFields(payload: string): Record<string, string> {
  const compact = payload.replace(/[\n\r\u001e]/g, '');
  const hits: Array<{ code: string; index: number }> = [];
  for (const code of FIELD_CODE_SET) {
    let from = 0;
    while (from < compact.length) {
      const index = compact.indexOf(code, from);
      if (index < 0) break;
      hits.push({ code, index });
      from = index + 3;
    }
  }
  hits.sort((a, b) => a.index - b.index || b.code.length - a.code.length);
  const filtered: Array<{ code: string; index: number }> = [];
  for (const hit of hits) {
    if (filtered.some(existing => hit.index < existing.index + 3 && hit.index >= existing.index)) continue;
    filtered.push(hit);
  }
  const fields: Record<string, string> = {};
  for (let i = 0; i < filtered.length; i++) {
    const start = filtered[i].index + 3;
    const end = i + 1 < filtered.length ? filtered[i + 1].index : compact.length;
    const value = compact.slice(start, end).trim();
    if (value && !fields[filtered[i].code]) fields[filtered[i].code] = value;
  }
  return fields;
}

function extractFields(payload: string): Record<string, string> {
  const fields: Record<string, string> = {};
  const lines = payload.split('\n').map(line => line.trim()).filter(Boolean);
  for (const line of lines) {
    const embedded = line.match(/(?:DL|ID)(DAQ.*)$/);
    const source = embedded ? embedded[1] : line;
    const match = source.match(/^([A-Z]{3})(.*)$/);
    if (match && FIELD_CODE_SET.has(match[1]) && !match[2].includes('DAA') && !/D[A-Z]{2}/.test(match[2].slice(0, 8))) {
      fields[match[1]] = match[2].trim();
    } else if (embedded) {
      Object.assign(fields, scanCompactFields(embedded[1]));
    }
  }
  const scanned = scanCompactFields(payload);
  for (const [code, value] of Object.entries(scanned)) {
    if (!fields[code]) fields[code] = value;
  }
  return fields;
}

function issuerFromHeader(payload: string): string {
  const iin = payload.match(/ANSI\s*(\d{6})/i)?.[1] || payload.match(/\b(6360\d{2})\b/)?.[1];
  return (iin && IIN_STATES[iin]) || '';
}

function formatAamvaDate(value: string | undefined): string | undefined {
  const digits = (value || '').replace(/\D/g, '');
  if (digits.length !== 8) return undefined;
  const first = digits.slice(0, 4);
  if (/^(19|20)\d{2}$/.test(first)) return `${digits.slice(4, 6)}/${digits.slice(6, 8)}/${first}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

function formatZip(value: string | undefined): string {
  const digits = (value || '').replace(/[^\d]/g, '');
  if (digits.length >= 9 && !digits.endsWith('0000')) return `${digits.slice(0, 5)}-${digits.slice(5, 9)}`;
  if (digits.length >= 5) return digits.slice(0, 5);
  return (value || '').trim();
}

function cleanNamePart(value: string | undefined): string {
  return (value || '').replace(/,/g, ' ').replace(/\s+/g, ' ').trim();
}

function namesFromFields(fields: Record<string, string>) {
  const lastName = cleanNamePart(fields.DCS || fields.DAB);
  const given = cleanNamePart(fields.DCT || [fields.DAC, fields.DAD, fields.DAE].filter(Boolean).join(' '));
  const firstName = cleanNamePart(fields.DAC) || given.split(' ')[0] || '';
  const middleName = cleanNamePart(fields.DAD) || given.split(' ').slice(1).join(' ');
  if (lastName || given || firstName) {
    return {
      firstName,
      middleName,
      lastName,
      fullName: [given || firstName, lastName].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim(),
    };
  }
  const rawCombined = (fields.DAA || '').trim();
  const combined = cleanNamePart(rawCombined);
  if (!combined) return { firstName: '', middleName: '', lastName: '', fullName: '' };
  if (rawCombined.includes(',')) {
    const comma = rawCombined.indexOf(',');
    const last = rawCombined.slice(0, comma);
    const rest = rawCombined.slice(comma + 1);
    const parts = cleanNamePart(rest).split(' ').filter(Boolean);
    return { lastName: cleanNamePart(last), firstName: parts[0] || '', middleName: parts.slice(1).join(' '), fullName: [...parts, cleanNamePart(last)].filter(Boolean).join(' ') };
  }
  const parts = combined.split(' ').filter(Boolean);
  return { firstName: parts[0] || '', middleName: parts.slice(1, -1).join(' '), lastName: parts.at(-1) || '', fullName: combined };
}

function composeAddress(street: string, street2: string, city: string, state: string, zip: string): string {
  const line = [street, street2].filter(Boolean).join(' ');
  if (!line && !city && !zip) return '';
  const locality = [city, [state, zip].filter(Boolean).join(' ')].filter(Boolean).join(' ');
  return [line, locality].filter(Boolean).join(', ');
}

export function parseAamvaPdf417(raw: string): AamvaLicenseFields | null {
  if (!looksLikeAamvaBarcode(raw)) return null;
  const payload = normalizePayload(raw);
  const fields = extractFields(payload);
  const names = namesFromFields(fields);
  const street = cleanNamePart(fields.DAG);
  const street2 = cleanNamePart(fields.DAH);
  const city = cleanNamePart(fields.DAI);
  const state = (fields.DAJ || '').trim().toUpperCase().slice(0, 2);
  const zip = formatZip(fields.DAK);
  const idState = state || issuerFromHeader(payload);
  const idNumber = (fields.DAQ || '').replace(/\s+/g, '').toUpperCase();
  const compactHeader = payload.replace(/\s+/g, '');
  const idType = /IDDAQ|ANSI\d{6}\d{2}ID/.test(compactHeader) && !/DLDAQ/.test(compactHeader)
    ? 'State ID' : 'Driver License';
  return {
    fullName: names.fullName,
    firstName: names.firstName,
    middleName: names.middleName,
    lastName: names.lastName,
    idNumber,
    idState,
    idType,
    street,
    street2,
    city,
    state: state || idState,
    zip,
    country: (fields.DCG || 'USA').trim().toUpperCase(),
    address: composeAddress(street, street2, city, state || idState, zip),
    dob: formatAamvaDate(fields.DBB),
    issueDate: formatAamvaDate(fields.DBD),
    expDate: formatAamvaDate(fields.DBA),
    source: 'barcode',
  };
}

export function aamvaToLicenseReadResult(parsed: AamvaLicenseFields): LicenseReadResult {
  const required = [['fullName', 'Full name'], ['idNumber', 'ID number'], ['idState', 'Issuing state'], ['address', 'Address']] as const;
  const missingFields = required.filter(([key]) => !parsed[key]).map(([, label]) => label);
  const fieldsExtractedCount = [parsed.fullName, parsed.idNumber, parsed.idState, parsed.address, parsed.dob, parsed.expDate].filter(Boolean).length;
  return {
    fullName: parsed.fullName,
    idNumber: parsed.idNumber,
    idState: parsed.idState,
    idType: parsed.idType,
    address: parsed.address,
    dob: parsed.dob,
    issueDate: parsed.issueDate,
    expDate: parsed.expDate,
    confidence: missingFields.length ? 80 : 99,
    extractedRawText: '',
    fieldsExtractedCount,
    status: missingFields.length === 0 ? 'READ' : fieldsExtractedCount > 0 ? 'PARTIAL' : 'UNREADABLE',
    missingFields,
  };
}
