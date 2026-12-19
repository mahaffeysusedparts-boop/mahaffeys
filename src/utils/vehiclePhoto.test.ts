import { describe, expect, it } from 'vitest';
import { vehicleHasPhoto, vehiclePhotoSrc } from './vehiclePhoto';

describe('vehicle photo placeholder', () => {
  it('treats missing photos as N/A instead of a broken image URL', () => {
    expect(vehicleHasPhoto(undefined)).toBe(false);
    expect(vehicleHasPhoto('')).toBe(false);
    expect(vehicleHasPhoto('   ')).toBe(false);
    expect(vehiclePhotoSrc(undefined)).toBe('');
    expect(vehiclePhotoSrc('/api/uploads/abc')).toBe('/api/uploads/abc');
  });
});
