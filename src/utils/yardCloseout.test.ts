import { expect, it } from 'vitest';
import {
  buildDayCloseout, buildTrueProfit, defaultCopartSettings, isSoldLot, isYardManagerRole,
  matchVehicleByVin, parseLotCsv, parseLotJson, priceCopartLot, recentBusinessRange, resolveTowCost,
} from './yardCloseout';

const settings = defaultCopartSettings();

it('counts completed payouts on the Eastern paid day, otherwise the created day, split cash and check', () => {
  const closeout = buildDayCloseout({
    date: '2026-01-02',
    entry: {
      date: '2026-01-02', junkyardSales: 200, customerCount: 4, notes: 'rain',
      enteredById: 'u1', enteredByName: 'Ada', enteredAt: '2026-01-03T02:00:00Z',
      updatedById: 'u1', updatedByName: 'Ada', updatedAt: '2026-01-03T02:00:00Z',
    },
    tickets: [
      { status: 'COMPLETED', createdAt: '2026-01-02T04:30:00Z', finalPayout: 100, payoutMethod: 'Cash', buying: { payment: { paidAt: '2026-01-02T05:30:00Z', method: 'Check' } } },
      { status: 'COMPLETED', createdAt: '2026-01-02T15:00:00Z', finalPayout: 40, payoutMethod: 'Cash' },
      { status: 'COMPLETED', createdAt: '2026-01-02T15:00:00Z', finalPayout: 15, payoutMethod: 'ACH Direct Transfer' },
      { status: 'VOIDED', createdAt: '2026-01-02T15:00:00Z', finalPayout: 999, payoutMethod: 'Cash' },
      { status: 'COMPLETED', createdAt: '2026-01-02T04:30:00Z', finalPayout: 70, payoutMethod: 'Cash' },
    ],
    shipments: [
      { status: 'SETTLED', settlement: { settledAt: '2026-01-02T18:00:00Z', amountPaid: 500 } },
      { status: 'VOIDED', settlement: { settledAt: '2026-01-02T18:00:00Z', amountPaid: 80 } },
    ],
    lots: [
      { ...priceCopartLot({ lotNumber: '1', vin: null, year: 2012, make: 'Ford', model: 'F-150', saleDate: '2026-01-02', auctionLocation: 'SC - Columbia', status: 'Sold', runCount: 2, reserve: 400, highBid: 1000, salePrice: 1000, copartCharges: 100, towCostOverride: null, extras: {}, updatedById: null, updatedByName: null, updatedAt: null }, settings, []), salePrice: 1000, copartCharges: 100, towCostOverride: null, saleDate: '2026-01-02', status: 'Sold', auctionLocation: 'SC - Columbia' },
      { lotNumber: '2', vin: null, year: null, make: null, model: null, saleDate: '2026-01-02', auctionLocation: 'SC-Columbia', status: 'Awaiting Sale', runCount: 1, reserve: null, highBid: 300, salePrice: null, copartCharges: 0, towCostOverride: null, extras: {}, updatedById: null, updatedByName: null, updatedAt: null },
    ],
    settings,
  });
  expect(closeout.scalePayouts).toEqual({ cash: 40, check: 100, other: 15, total: 155, ticketCount: 3 });
  expect(closeout.junkyardSales).toBe(200);
  expect(closeout.customers).toBe(4);
  expect(closeout.averageSpentPerCustomer).toBe(50);
  expect(closeout.copartNet).toBe(690);
  expect(closeout.copartSoldCount).toBe(1);
  expect(closeout.millPayments).toBe(500);
  expect(closeout.profit).toBe(200 + 690 + 500 - 155);
  const withVoidedCash = buildDayCloseout({
    date: '2026-01-02',
    entry: null,
    tickets: [
      { status: 'VOIDED', createdAt: '2026-01-01T15:00:00.000Z', finalPayout: 25, buying: { stage: 'VOIDED', payment: { paidAt: '2026-01-02T16:00:00.000Z', method: 'Cash' } } },
      { status: 'PENDING', ticketType: 'CAR_SALVAGE', createdAt: '2026-01-02T16:00:00.000Z', finalPayout: 300, payoutMethod: 'Check' },
    ],
    shipments: [],
    lots: [],
    settings,
  });
  expect(withVoidedCash.scalePayouts).toEqual({ cash: 25, check: 300, other: 0, total: 325, ticketCount: 2 });
});

it('uses a $3 per mile tow and 70 miles to SC-Columbia unless the lot overrides it', () => {
  expect(resolveTowCost({ auctionLocation: 'Copart SC Columbia', towCostOverride: null }, settings)).toMatchObject({ towCost: 210, towMiles: 70, towSource: 'location' });
  expect(resolveTowCost({ auctionLocation: 'TX-Dallas', towCostOverride: null }, settings)).toMatchObject({ towCost: 210, towSource: 'default' });
  const dallas = { ...settings, locationMiles: { ...settings.locationMiles, 'TX-Dallas': 900 } };
  expect(resolveTowCost({ auctionLocation: 'TX-Dallas', towCostOverride: null }, dallas).towCost).toBe(2700);
  expect(resolveTowCost({ auctionLocation: 'SC-Columbia', towCostOverride: 50 }, settings)).toMatchObject({ towCost: 50, towSource: 'override' });
  expect(isSoldLot({ status: 'Sold', salePrice: 0 })).toBe(true);
  expect(isSoldLot({ status: 'On Approval', salePrice: 400 })).toBe(false);
  expect(isSoldLot({ status: '', salePrice: 400 })).toBe(true);
});

it('maps Copart CSV aliases, keeps unknown columns, and upserts by lot number', () => {
  const csv = [
    'Lot #,VIN,Description,Sale Date,Location,Item Status,Runs,Reserve Price,High Bid,Sale Price,Seller Fees,Mystery,Tow',
    '88,1hgcm82633a004352,2014 Ford F-150,3/14/2026,SC-Columbia,Sold,2,"$1,200.00",$1500,$2000,$180,keep-me,',
    '88,1HGCM82633A004352,2014 Ford F-150,3/14/2026,SC-Columbia,Sold,3,$1200,$1600,$2100,$90,second,',
  ].join('\n');
  const parsed = parseLotCsv(csv);
  expect(parsed.skipped).toEqual([]);
  expect(parsed.patches).toHaveLength(1);
  const patch = parsed.patches[0];
  expect(patch.lotNumber).toBe('88');
  expect(patch.fields).toMatchObject({
    vin: '1HGCM82633A004352', year: 2014, make: 'Ford', model: 'F-150', saleDate: '2026-03-14',
    auctionLocation: 'SC-Columbia', status: 'Sold', runCount: 3, reserve: 1200, highBid: 1600, salePrice: 2100, copartCharges: 90,
  });
  expect(patch.extras).toEqual({ Mystery: 'second' });
  expect(patch.fields.towCostOverride).toBeUndefined();
});

it('imports Copart rows when Reserve is Yes and the dollars are in Reserve Amount', () => {
  const csv = [
    'Lot #,VIN,Description,Sale Date,Location,Item Status,Runs,Reserve,Reserve Amount,High Bid,Sale Price,Seller Fees,Tow',
    '101,1HGCM82633A004352,2014 Ford F-150,3/14/2026,SC-Columbia,Sold,2,Yes,1200,1500,2000,180,',
    '102,1HGCM82633A004353,2012 Honda Accord,3/14/2026,SC-Columbia,Sold,1,No,,800,900,90,',
  ].join('\n');
  const parsed = parseLotCsv(csv);
  expect(parsed.skipped).toEqual([]);
  expect(parsed.patches.map((patch) => patch.lotNumber)).toEqual(['101', '102']);
  expect(parsed.patches[0].fields.reserve).toBe(1200);
  expect(parsed.patches[1].fields.reserve).toBeUndefined();
});

it('accepts JSON lots and matches the yard car by VIN', () => {
  const parsed = parseLotJson([{ lotNumber: '9', vin: '1hgcm82633a004352', salePrice: 800, status: 'Sold', saleDate: '2026-03-14', copartCharges: 0 }]);
  expect(parsed.patches[0].fields.copartCharges).toBe(0);
  const vehicle = matchVehicleByVin('1HGCM82633A004352', [
    { id: 'crushed', vin: '1hgcm82633a004352', status: 'CRUSHED', purchasePrice: 10 },
    { id: 'live', vin: '1HG-CM82633A004352', status: 'AVAILABLE', year: 2003, make: 'Honda', model: 'Accord', purchasePrice: 250 },
  ]);
  expect(vehicle).toMatchObject({ id: 'live', purchasePrice: 250 });
  const priced = priceCopartLot({
    ...defaultLot(), lotNumber: '9', vin: '1HGCM82633A004352', saleDate: '2026-03-14', status: 'Sold', salePrice: 800, copartCharges: 0,
  }, settings, [{ id: 'live', vin: '1HGCM82633A004352', purchasePrice: 250, status: 'AVAILABLE' }]);
  expect(priced.net).toBe(800 - 210);
  expect(priced.saleVersusCost).toBe(550);
  expect(priced.vehicle?.purchasePrice).toBe(250);
});

it('totals true profit across Eastern days and leaves a missing close-out marked', () => {
  const report = buildTrueProfit({
    from: '2026-07-01', to: '2026-07-02', entries: [{
      date: '2026-07-01', junkyardSales: 80, customerCount: 2, notes: '',
      enteredById: 'u', enteredByName: 'Ada', enteredAt: '2026-07-02T02:00:00Z', updatedById: 'u', updatedByName: 'Ada', updatedAt: '2026-07-02T02:00:00Z',
    }], tickets: [], shipments: [], lots: [], settings,
  });
  expect(report.days.map((day) => day.junkyardSalesEntered)).toEqual([true, false]);
  expect(report.days[0].averageSpentPerCustomer).toBe(40);
  expect(report.days[1].customers).toBeNull();
  expect(report.totals.customers).toBe(2);
  expect(report.totals.averageSpentPerCustomer).toBe(40);
  expect(report.totals.profit).toBe(80);
  expect(recentBusinessRange(1, new Date('2026-01-02T04:30:00Z'))).toEqual({ from: '2026-01-01', to: '2026-01-01' });
  expect(isYardManagerRole('yard_manager')).toBe(true);
  expect(isYardManagerRole('yard_employee')).toBe(false);
  expect(isYardManagerRole('scale_operator')).toBe(false);
});

function defaultLot() {
  return {
    lotNumber: 'x', vin: null, year: null, make: null, model: null, saleDate: null, auctionLocation: 'SC-Columbia', status: null,
    runCount: null, reserve: null, highBid: null, salePrice: null, copartCharges: 0, towCostOverride: null, extras: {},
    updatedById: null, updatedByName: null, updatedAt: null,
  };
}
