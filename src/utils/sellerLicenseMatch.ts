import { customerService } from '@/services/customerService';
import type { Customer } from '@/types/scrap';

export async function findReturningSellerByLicense(idNumber: string): Promise<Customer | null> {
  const needle = idNumber.trim();
  if (needle.length < 4) return null;
  try {
    const result = await customerService.list({ search: needle, pageSize: 20 });
    const matches = result.customers.filter(customer => customer.idNumber.trim().toUpperCase() === needle.toUpperCase());
    return matches.length === 1 ? matches[0] : null;
  } catch {
    return null;
  }
}

export function returningSellerFill(customer: Customer) {
  return {
    fullName: customer.fullName,
    phone: customer.phone || '',
    address: customer.address || '',
    idNumber: customer.idNumber,
    idState: customer.idState,
    idType: customer.idType,
    idPhotoUrl: customer.idPhotoUrl || '',
    scrapPermitPhotoUrl: customer.scrapPermitPhotoUrl || '',
  };
}
