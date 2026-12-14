import type { WeightUnit } from '@/types/scrap';

const POUNDS_PER_KILOGRAM = 2.2046226218487757;

export function toPounds(weight: number, unit: WeightUnit): number {
  return unit === 'KG' ? weight * POUNDS_PER_KILOGRAM : weight;
}

export function fromPounds(pounds: number, unit: WeightUnit): number {
  return unit === 'KG' ? pounds / POUNDS_PER_KILOGRAM : pounds;
}

/**
 * Zero and tare are stored in pounds and applied separately.
 * Net is not forced up to zero: a platform below tare stays negative.
 */
export function applyScaleOffsets(rawPounds: number, zeroOffsetPounds: number, tarePounds: number) {
  const grossPounds = rawPounds - zeroOffsetPounds;
  return { grossPounds, netPounds: grossPounds - tarePounds };
}
