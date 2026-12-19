import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { describe, expect, it } from 'vitest';
import { parseAamvaPdf417 } from './aamvaPdf417';
import { decodePdf417FromRgba } from './pdf417Decode';

const fixtures = dirname(fileURLToPath(import.meta.url));

async function decodeFixture(name: string, rotate = false) {
  const image = await loadImage(readFileSync(join(fixtures, 'fixtures', name)));
  const canvas = createCanvas(rotate ? image.height : image.width, rotate ? image.width : image.height);
  const context = canvas.getContext('2d');
  if (rotate) {
    context.translate(canvas.width, 0);
    context.rotate(Math.PI / 2);
  }
  context.drawImage(image, 0, 0);
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
  return decodePdf417FromRgba(pixels.data, pixels.width, pixels.height);
}

describe('PDF417 image decoding', () => {
  it('decodes South Carolina and North Carolina AAMVA barcodes from images', async () => {
    const sc = parseAamvaPdf417(await decodeFixture('sc-aamva-pdf417.png') || '');
    const nc = parseAamvaPdf417(await decodeFixture('nc-aamva-pdf417.png') || '');
    expect(sc).toMatchObject({ idState: 'SC', idNumber: '123456789', fullName: 'JOHN MICHAEL DOE' });
    expect(nc).toMatchObject({ idState: 'NC', idNumber: '000123456789', city: 'RALEIGH' });
  });

  it('still reads a sideways barcode scan', async () => {
    const parsed = parseAamvaPdf417(await decodeFixture('sc-aamva-pdf417.png', true) || '');
    expect(parsed?.idNumber).toBe('123456789');
  });
});
