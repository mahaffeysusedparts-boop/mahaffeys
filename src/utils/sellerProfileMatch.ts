import type { Customer } from '@/types/scrap';

const PROFILE_KEYS = ['fullName', 'phone', 'idType', 'idNumber', 'idState', 'address', 'vehicleLicensePlate', 'idPhotoUrl', 'scrapPermitPhotoUrl'] as const;

export function sellerProfileChanged(
  saved: Pick<Customer, typeof PROFILE_KEYS[number]> | null | undefined,
  next: Partial<Pick<Customer, typeof PROFILE_KEYS[number]>>,
): boolean {
  if (!saved) return true;
  return PROFILE_KEYS.some((key) => String(saved[key] ?? '').trim() !== String(next[key] ?? '').trim());
}

export function sellerEditorChanged(
  ticket: { customerPhone?: string; customerAddress?: string; customerIdNumber?: string; vehicleLicensePlate?: string; complianceCaptures?: { idPhotoUrl?: string; scrapPermitPhotoUrl?: string } },
  profile: { address?: string; idNumber?: string; idState?: string; idType?: string; idPhotoUrl?: string; scrapPermitPhotoUrl?: string } | null | undefined,
  next: { phone: string; address: string; idNumber: string; idState: string; idType: string; plate: string; idPhotoUrl?: string; scrapPermitPhotoUrl?: string },
): boolean {
  const baseline = {
    phone: ticket.customerPhone ?? '',
    address: ticket.customerAddress || profile?.address || '',
    idNumber: ticket.customerIdNumber || profile?.idNumber || '',
    idState: profile?.idState ?? '',
    idType: profile?.idType ?? '',
    plate: ticket.vehicleLicensePlate ?? '',
    idPhotoUrl: ticket.complianceCaptures?.idPhotoUrl || profile?.idPhotoUrl || '',
    scrapPermitPhotoUrl: ticket.complianceCaptures?.scrapPermitPhotoUrl || profile?.scrapPermitPhotoUrl || '',
  };
  return (['phone', 'address', 'idNumber', 'idState', 'idType', 'plate', 'idPhotoUrl', 'scrapPermitPhotoUrl'] as const)
    .some((key) => String(baseline[key] ?? '').trim() !== String(next[key] ?? '').trim());
}
