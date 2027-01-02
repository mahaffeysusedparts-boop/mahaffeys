import type { Customer } from '@/types/scrap';

export interface CustomerLookupHit extends Customer {
  idLast4?: string;
  idMasked?: string;
}

export function maskCustomerId(idNumber: string | undefined) {
  const value = (idNumber || '').trim();
  if (!value) return '';
  if (value.length <= 4) return `••••${value}`;
  return `••••${value.slice(-4)}`;
}

/** Fields filled immediately from a lookup hit, without waiting on ticket history. */
export function instantCustomerFill(customer: CustomerLookupHit) {
  return {
    id: customer.id,
    fullName: customer.fullName,
    phone: customer.phone || '',
    address: customer.address || '',
    idNumber: customer.idNumber || '',
    idState: customer.idState || '',
    idType: customer.idType,
    idPhotoUrl: customer.idPhotoUrl || '',
    scrapPermitUrl: customer.scrapPermitUrl || '',
    vehicleLicensePlate: customer.vehicleLicensePlate || '',
    customerCode: customer.customerCode || '',
    hasAccount: Boolean(customer.hasAccount),
    hasIdPhoto: Boolean(customer.idPhotoUrl || customer.hasIdPhoto),
    hasScrapPermit: Boolean(customer.scrapPermitUrl || customer.hasScrapPermit),
  };
}

export function customerSignupUrl(origin = typeof window !== 'undefined' ? window.location.origin : 'https://app.mahaffeysusedparts.com') {
  return `${origin.replace(/\/$/, '')}/customer/signup`;
}
