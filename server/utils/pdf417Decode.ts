import { createRequire } from 'node:module';
import { decodePdf417FromRgba } from '../../src/utils/pdf417Decode';

const require = createRequire(import.meta.url);

export async function decodePdf417FromImageBytes(bytes: Buffer): Promise<string | null> {
  try {
    const { createCanvas, loadImage } = require('@napi-rs/canvas') as typeof import('@napi-rs/canvas');
    const image = await loadImage(bytes);
    const canvas = createCanvas(image.width, image.height);
    const context = canvas.getContext('2d');
    context.drawImage(image, 0, 0);
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
    return decodePdf417FromRgba(pixels.data, pixels.width, pixels.height);
  } catch {
    return null;
  }
}
