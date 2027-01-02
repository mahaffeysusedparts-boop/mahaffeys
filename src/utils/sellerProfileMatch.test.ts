import { describe, expect, it } from 'vitest';
import { sellerEditorChanged, sellerProfileChanged } from './sellerProfileMatch';

describe('known seller matching', () => {
  it('treats an unchanged saved seller as already attached', () => {
    const saved = { fullName: 'Pat Returning', phone: '8645550101', idType: 'Driver License' as const, idNumber: 'D1234567', idState: 'SC', address: '100 Yard Rd', vehicleLicensePlate: 'ABC123', idPhotoUrl: '/api/uploads/id' };
    expect(sellerProfileChanged(saved, saved)).toBe(false);
    expect(sellerProfileChanged(saved, { ...saved, phone: '8645550199' })).toBe(true);
    expect(sellerProfileChanged(saved, { ...saved, scrapPermitPhotoUrl: '/api/uploads/permit' })).toBe(true);
  });

  it('does not treat re-selecting the same scale seller as a correction', () => {
    const ticket = { customerPhone: '8645550101', customerAddress: '100 Yard Rd', customerIdNumber: 'D1234567', vehicleLicensePlate: 'ABC123', complianceCaptures: { idPhotoUrl: '/api/uploads/id' } };
    const profile = { address: '100 Yard Rd', idNumber: 'D1234567', idState: 'SC', idType: 'Driver License', idPhotoUrl: '/api/uploads/id' };
    expect(sellerEditorChanged(ticket, profile, { phone: '8645550101', address: '100 Yard Rd', idNumber: 'D1234567', idState: 'SC', idType: 'Driver License', plate: 'ABC123', idPhotoUrl: '/api/uploads/id' })).toBe(false);
    expect(sellerEditorChanged(ticket, profile, { phone: '8645550101', address: '200 New Rd', idNumber: 'D1234567', idState: 'SC', idType: 'Driver License', plate: 'ABC123', idPhotoUrl: '/api/uploads/id' })).toBe(true);
    expect(sellerEditorChanged(ticket, profile, { phone: '8645550101', address: '100 Yard Rd', idNumber: 'D1234567', idState: 'SC', idType: 'Driver License', plate: 'ABC123', idPhotoUrl: '/api/uploads/id', scrapPermitPhotoUrl: '/api/uploads/permit' })).toBe(true);
  });
});
