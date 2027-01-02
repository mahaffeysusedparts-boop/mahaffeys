import { describe, expect, it } from 'vitest';
import type { MetalGrade, Ticket } from '@/types/scrap';
import { applyTicketAmendment, isAdminEditableSellerTicket, payoutDifferenceLabel } from './ticketAmend';
import { generateLawEnforcementLogCsv, generateNMVTISCsv } from './complianceUtils';
import { paidTicket } from './paidTickets';

const metals: MetalGrade[] = [
  { id: 'steel', name: 'Steel', code: 'ST', category: 'Ferrous', ratePerLb: 0.1, description: '' },
  { id: 'copper', name: 'Copper', code: 'CU', category: 'Non-Ferrous', ratePerLb: 3, description: '' },
];

const actor = { id: 'admin-1', name: 'Ada Admin' };

function paidScrap(overrides: Partial<Ticket> = {}): Ticket {
  return {
    id: '2026-40', ticketType: 'SCRAP_METAL', createdAt: '2026-12-01T15:00:00.000Z', status: 'COMPLETED',
    customerName: 'Pat Seller', customerIdNumber: 'D123', vehicleLicensePlate: 'ABC123',
    scrapLines: [{
      id: 'line-1', metalGradeId: 'steel', metalName: 'Steel', metalCategory: 'Ferrous',
      grossWeight: 200, tareWeight: 50, netWeight: 150, deductionPercent: 0, deductionLbs: 0,
      billableWeight: 150, ratePerLb: 0.1, lineTotal: 15, weighingMode: 'SINGLE_WEIGHT', sourceCaptureIds: ['cap-1'],
    }],
    grossTotal: 15, totalDeductions: 0, finalPayout: 15, payoutMethod: 'Cash', operatorName: 'Scale',
    complianceCaptures: { idPhotoUrl: '/api/uploads/original-id' },
    buying: { version: 1, revision: 4, stage: 'PAID', payment: { id: 'pay-1', method: 'Cash', amount: 15, paidAt: '2026-12-01T15:10:00.000Z', paidBy: 'Scale' } },
    ...overrides,
  };
}

function carTicket(): Ticket {
  return {
    id: 'CAR-9', ticketType: 'CAR_SALVAGE', createdAt: '2026-12-02T15:00:00.000Z', status: 'PENDING',
    customerName: 'Kim Seller', customerIdNumber: 'K999', vehicleLicensePlate: 'CAR999',
    carRecord: {
      vin: '1HGCM82633A004352', year: 2003, make: 'Honda', model: 'Accord', color: 'Blue',
      titleStatus: 'Salvage Title', hasCatalyticConverter: true, catCondition: 'Original OEM',
      hasEngineAndTrans: true, hasBattery: true, hasAluminumRims: true, fluidsDrained: false,
      pricingMode: 'FLAT_RATE', vehicleWeightLbs: 3200, ratePerTon: 0, flatRate: 250, catBonus: 0,
      engineBonus: 0, batteryBonus: 0, deductions: 0, totalPayout: 250, purchasePrice: 250,
    },
    complianceCaptures: { vehiclePhotoUrl: '/api/uploads/car', idPhotoUrl: '/api/uploads/id', personPhotoUrl: '/api/uploads/face', licensePlatePhotoUrl: '/api/uploads/plate', loadPhotoUrl: '/api/uploads/load' },
    grossTotal: 250, totalDeductions: 0, finalPayout: 250, payoutMethod: 'Check', checkNumber: '1001', operatorName: 'Desk',
  };
}

describe('admin finalized ticket amendments', () => {
  it('lets an administrator correct a paid scrap ticket and records before/after values', () => {
    const before = paidScrap();
    const { ticket, edit } = applyTicketAmendment(before, {
      reason: 'Wrong tare entered',
      revision: 4,
      scrapLines: [{ id: 'line-1', metalGradeId: 'steel', grossWeight: 200, tareWeight: 40, ratePerLb: 0.1 }],
      notes: 'Corrected tare',
    }, metals, actor, '2026-12-03T12:00:00.000Z');
    expect(ticket.finalPayout).toBe(16);
    expect(ticket.scrapLines?.[0].billableWeight).toBe(160);
    expect(ticket.buying?.payment?.amount).toBe(15);
    expect(ticket.payoutSettlement).toMatchObject({ originalPaid: 15, correctedPayout: 16, difference: 1, status: 'OWED_TO_SELLER' });
    expect(payoutDifferenceLabel(ticket.payoutSettlement)).toContain('owes seller $1.00');
    expect(ticket.adminEdited).toBe(true);
    expect(edit.reason).toBe('Wrong tare entered');
    expect(edit.by).toBe('Ada Admin');
    expect(edit.changes.some((change) => change.field === 'finalPayout' && change.before === 15 && change.after === 16)).toBe(true);
    expect(paidTicket(ticket)?.amount).toBe(16);
    expect(generateLawEnforcementLogCsv([ticket], 'Yard')).toContain('16.00');
  });

  it('updates NMVTIS and police exports after a car ticket correction', () => {
    const { ticket } = applyTicketAmendment(carTicket(), {
      reason: 'VIN keyed wrong',
      revision: 0,
      customerName: 'Kim Corrected',
      carRecord: { vin: '1HGCM82633A004353', make: 'Honda', model: 'Civic', purchasePrice: 275 },
    }, metals, actor);
    expect(ticket.finalPayout).toBe(275);
    expect(ticket.payoutSettlement).toMatchObject({ originalPaid: 250, correctedPayout: 275, status: 'OWED_TO_SELLER' });
    const nmvtis = generateNMVTISCsv([ticket], 'ENTITY');
    expect(nmvtis).toContain('1HGCM82633A004353');
    expect(nmvtis).toContain('Kim Corrected');
    expect(nmvtis).toContain('275.00');
    expect(generateLawEnforcementLogCsv([ticket], 'Yard')).toContain('Civic');
  });

  it('keeps original photos and refuses voided tickets', () => {
    expect(() => applyTicketAmendment(paidScrap(), {
      reason: 'Replace ID photo', revision: 4, addedCaptures: { idPhotoUrl: '/api/uploads/new-id' },
    }, metals, actor)).toThrow('Original ID and scale photos cannot be replaced or deleted');
    const withAdded = applyTicketAmendment(paidScrap({ complianceCaptures: {} }), {
      reason: 'Add missing ID photo', revision: 4, addedCaptures: { idPhotoUrl: '/api/uploads/added-id' }, notes: 'photo added',
    }, metals, actor);
    expect(withAdded.ticket.complianceCaptures?.idPhotoUrl).toBe('/api/uploads/added-id');
    const withPermit = applyTicketAmendment(paidScrap({ complianceCaptures: {} }), {
      reason: 'Add optional scrap permit', revision: 4, addedCaptures: { scrapPermitPhotoUrl: '/api/uploads/permit' },
    }, metals, actor);
    expect(withPermit.ticket.complianceCaptures?.scrapPermitPhotoUrl).toBe('/api/uploads/permit');
    expect(isAdminEditableSellerTicket(paidScrap({ status: 'VOIDED', buying: { version: 1, revision: 5, stage: 'VOIDED' } }))).toBe(false);
    expect(() => applyTicketAmendment(paidScrap({ status: 'VOIDED', buying: { version: 1, revision: 5, stage: 'VOIDED' } }), {
      reason: 'Should stay locked', revision: 5, notes: 'nope',
    }, metals, actor)).toThrow('Voided tickets cannot be edited');
  });

  it('does not treat draft tickets as finalized edits', () => {
    expect(isAdminEditableSellerTicket(paidScrap({ status: 'PENDING', buying: { version: 1, revision: 1, stage: 'DRAFT' } }))).toBe(false);
  });
});
