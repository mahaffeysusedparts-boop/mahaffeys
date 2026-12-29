import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SCALE_RECEIPT_CROP,
  isHShedScaleUploadName,
  isSavedUploadUrl,
  isScaleReceiptPhotoLabel,
  normalizeScaleReceiptCrop,
  parseScaleReceiptCrop,
  scaleReceiptCropFromSettings,
  scaleReceiptCropPixels,
  serializeScaleReceiptCrop,
  shouldZoomScaleReceiptPhoto,
  uploadFileNameFromHeaders,
} from './scaleReceiptCrop';

describe('scale receipt crop', () => {
  it('keeps the default crop on the scale deck with margin around the owner zoom', () => {
    expect(DEFAULT_SCALE_RECEIPT_CROP.x).toBeLessThan(0.38);
    expect(DEFAULT_SCALE_RECEIPT_CROP.y).toBeLessThan(0.18);
    expect(DEFAULT_SCALE_RECEIPT_CROP.x + DEFAULT_SCALE_RECEIPT_CROP.width).toBeGreaterThan(0.68);
    expect(DEFAULT_SCALE_RECEIPT_CROP.y + DEFAULT_SCALE_RECEIPT_CROP.height).toBeGreaterThan(0.46);
    expect(DEFAULT_SCALE_RECEIPT_CROP.width).toBeLessThan(0.5);
    expect(DEFAULT_SCALE_RECEIPT_CROP.height).toBeLessThan(0.5);
  });

  it('falls back to the default crop when settings are missing or invalid', () => {
    expect(normalizeScaleReceiptCrop(undefined)).toEqual(DEFAULT_SCALE_RECEIPT_CROP);
    expect(normalizeScaleReceiptCrop({ x: 'left' })).toEqual(DEFAULT_SCALE_RECEIPT_CROP);
    expect(scaleReceiptCropFromSettings({})).toEqual(DEFAULT_SCALE_RECEIPT_CROP);
  });

  it('clamps an admin crop so it stays inside the frame', () => {
    expect(normalizeScaleReceiptCrop({ x: -0.2, y: 0.9, width: 0.5, height: 0.5 })).toEqual({
      x: 0,
      y: 0.9,
      width: 0.5,
      height: 0.1,
    });
  });

  it('round-trips a serialized crop', () => {
    const serialized = serializeScaleReceiptCrop(DEFAULT_SCALE_RECEIPT_CROP);
    expect(parseScaleReceiptCrop(serialized)).toEqual(DEFAULT_SCALE_RECEIPT_CROP);
    expect(parseScaleReceiptCrop('nope')).toBeNull();
  });

  it('zooms only H-Shed vehicle and cargo receipt photos', () => {
    expect(isHShedScaleUploadName('shed-bridge-h-shed.jpg')).toBe(true);
    expect(isHShedScaleUploadName('license.jpg')).toBe(false);
    expect(isScaleReceiptPhotoLabel('CARGO LOAD')).toBe(true);
    expect(isScaleReceiptPhotoLabel('ID SCAN')).toBe(false);
    expect(shouldZoomScaleReceiptPhoto('VEHICLE', 'shed-bridge-h-shed.jpg')).toBe(true);
    expect(shouldZoomScaleReceiptPhoto('ID SCAN', 'shed-bridge-h-shed.jpg')).toBe(false);
    expect(shouldZoomScaleReceiptPhoto('CARGO LOAD', 'phone-load.jpg')).toBe(false);
  });

  it('recognizes saved upload URLs and reads the stored filename from headers', () => {
    expect(isSavedUploadUrl('/api/uploads/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')).toBe(true);
    expect(isSavedUploadUrl('/api/uploads/vehicle')).toBe(false);
    const headers = new Headers({
      'Content-Disposition': 'inline; filename="shed-bridge-h-shed.jpg"',
    });
    expect(uploadFileNameFromHeaders(headers)).toBe('shed-bridge-h-shed.jpg');
    expect(uploadFileNameFromHeaders(new Headers({ 'X-Upload-Filename': 'shed-bridge-h-shed.jpg' }))).toBe('shed-bridge-h-shed.jpg');
  });

  it('maps a normalized crop onto a 1920x1080 H-Shed frame', () => {
    expect(scaleReceiptCropPixels(DEFAULT_SCALE_RECEIPT_CROP, 1920, 1080)).toEqual({
      sx: 634,
      sy: 140,
      sw: 768,
      sh: 410,
    });
  });
});
