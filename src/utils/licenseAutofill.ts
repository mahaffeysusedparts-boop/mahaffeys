import type { DLScanResult } from './complianceUtils';

export type SellerLicenseField = 'fullName' | 'address' | 'idNumber' | 'idState' | 'idType';

export interface SellerLicenseFields {
  fullName?: string;
  address?: string;
  idNumber?: string;
  idState?: string;
  idType?: string;
}

export interface LicenseAutofillResult<T extends SellerLicenseFields> {
  next: T;
  filled: SellerLicenseField[];
  preserved: SellerLicenseField[];
}

const FIELD_LABELS: Record<SellerLicenseField, string> = {
  fullName: 'name',
  address: 'address',
  idNumber: 'ID number',
  idState: 'issuing state',
  idType: 'ID type',
};

function blank(value: string | undefined): boolean {
  return !value || !value.trim();
}

export function mergeLicenseFields<T extends SellerLicenseFields>(
  current: T,
  extracted: Partial<DLScanResult> | SellerLicenseFields,
  overwrite = false,
): LicenseAutofillResult<T> {
  const next = { ...current };
  const filled: SellerLicenseField[] = [];
  const preserved: SellerLicenseField[] = [];
  const keys: SellerLicenseField[] = ['fullName', 'address', 'idNumber', 'idState', 'idType'];
  for (const key of keys) {
    const incoming = extracted[key]?.trim();
    if (!incoming) continue;
    const existing = current[key];
    if (blank(existing) || overwrite) {
      if ((existing || '').trim() !== incoming) {
        (next as SellerLicenseFields)[key] = key === 'idState' ? incoming.toUpperCase() : incoming;
        filled.push(key);
      }
    } else if ((existing || '').trim() !== incoming) {
      preserved.push(key);
    }
  }
  return { next, filled, preserved };
}

export function licenseAutofillSummary(options: {
  source: 'barcode' | 'ocr' | 'vision-worker' | 'vision-api';
  filled: SellerLicenseField[];
  preserved: SellerLicenseField[];
  status: 'READ' | 'PARTIAL' | 'UNREADABLE';
}): string {
  const sourceLabel = options.source === 'barcode' ? 'ID barcode' : options.source === 'vision-api' ? 'AI vision' : 'ID photo OCR';
  if (options.status === 'UNREADABLE' && !options.filled.length) {
    return 'The ID could not be read. Enter the seller details manually — intake can continue.';
  }
  const filled = options.filled.map(field => FIELD_LABELS[field]);
  const preserved = options.preserved.map(field => FIELD_LABELS[field]);
  if (!filled.length && preserved.length) {
    return `Read the ${sourceLabel}, but kept the details already typed. Use Apply extracted info to replace them.`;
  }
  if (!filled.length) return `Read the ${sourceLabel}. Check the seller fields before saving.`;
  const filledText = `Filled ${filled.join(', ')} from the ${sourceLabel}.`;
  return preserved.length ? `${filledText} Kept existing ${preserved.join(', ')}.` : filledText;
}
