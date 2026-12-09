/** Admission price comes from Yard settings. A missing or bad value is free, never a hidden $2. */
export function gatePassFee(admissionFeeUsd: number | undefined): number {
  if (typeof admissionFeeUsd !== 'number' || !Number.isFinite(admissionFeeUsd) || admissionFeeUsd < 0) return 0;
  return Math.round(admissionFeeUsd * 100) / 100;
}

export function gatePassLabel(fee: number): string {
  if (fee <= 0) return 'Issue free gate pass';
  return `Issue $${fee.toFixed(2)} gate pass`;
}

/** A blank ID must not be stored as a made-up license number. */
export function gatePassIdNumber(value: string): string | null {
  const id = value.trim();
  if (!id || id.toUpperCase() === 'DL-VERIFIED') return null;
  return id;
}
