import { describe, expect, it } from 'vitest';
import { customerSignupUrl, instantCustomerFill, maskCustomerId } from './customerLookupFill';
import type { Customer } from '@/types/scrap';

const customer = {
  id: 'cust-1',
  fullName: 'Jamie Seller',
  phone: '8645550100',
  idType: 'Driver License',
  idNumber: 'SC998877',
  idState: 'SC',
  address: '12 Yard Road',
  createdAt: '2026-01-01T00:00:00.000Z',
  totalPayouts: 0,
  totalWeightLbs: 0,
  isCommercial: false,
  idPhotoUrl: '/api/uploads/id-photo',
  customerCode: 'MUP-AB12CD34',
  hasAccount: true,
} as Customer;

describe('counter customer lookup fill', () => {
  it('masks ID numbers to the last four characters', () => {
    expect(maskCustomerId('SC998877')).toBe('••••8877');
    expect(maskCustomerId('')).toBe('');
  });

  it('fills name, phone, address, ID, and saved photo immediately', () => {
    expect(instantCustomerFill(customer)).toMatchObject({
      fullName: 'Jamie Seller',
      phone: '8645550100',
      address: '12 Yard Road',
      idNumber: 'SC998877',
      idPhotoUrl: '/api/uploads/id-photo',
      customerCode: 'MUP-AB12CD34',
      hasAccount: true,
      hasIdPhoto: true,
    });
  });

  it('builds the public self-signup URL', () => {
    expect(customerSignupUrl('https://app.mahaffeysusedparts.com')).toBe('https://app.mahaffeysusedparts.com/customer/signup');
  });
});
