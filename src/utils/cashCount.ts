export interface BillCounts {
  bills100: number;
  bills50: number;
  bills20: number;
  bills10: number;
  bills5: number;
  bills1: number;
}

/** A physical count starts empty so nobody confirms a made-up drawer. */
export function blankBillCounts(): BillCounts {
  return { bills100: 0, bills50: 0, bills20: 0, bills10: 0, bills5: 0, bills1: 0 };
}

export function countedBillTotal(counts: BillCounts): number {
  return counts.bills100 * 100 + counts.bills50 * 50 + counts.bills20 * 20 + counts.bills10 * 10 + counts.bills5 * 5 + counts.bills1;
}

/** Adding cash starts blank, not at a preset $2,000. */
export function blankCashAdd(): { amount: string; notes: string } {
  return { amount: '', notes: '' };
}
