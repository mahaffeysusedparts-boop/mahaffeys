import { BinaryBitmap, HybridBinarizer, GlobalHistogramBinarizer, PDF417Reader, RGBLuminanceSource } from '@zxing/library';

function rgbaToLuminance(data: ArrayLike<number>, width: number, height: number): Uint8ClampedArray {
  const luminances = new Uint8ClampedArray(width * height);
  for (let i = 0, j = 0; i < width * height; i++, j += 4) {
    luminances[i] = (data[j] * 77 + data[j + 1] * 150 + data[j + 2] * 29) >> 8;
  }
  return luminances;
}

function rotateLuminance(source: Uint8ClampedArray, width: number, height: number): { data: Uint8ClampedArray; width: number; height: number } {
  const data = new Uint8ClampedArray(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      data[x * height + (height - 1 - y)] = source[y * width + x];
    }
  }
  return { data, width: height, height: width };
}

function decodeLuminance(luminances: Uint8ClampedArray, width: number, height: number): string | null {
  const source = new RGBLuminanceSource(luminances, width, height);
  for (const Binarizer of [HybridBinarizer, GlobalHistogramBinarizer]) {
    try {
      const result = new PDF417Reader().decode(new BinaryBitmap(new Binarizer(source)));
      const text = result.getText();
      if (text) return text;
    } catch {
      /* try the next binarizer or orientation */
    }
  }
  try {
    const inverted = source.invert();
    const result = new PDF417Reader().decode(new BinaryBitmap(new HybridBinarizer(inverted)));
    return result.getText() || null;
  } catch {
    return null;
  }
}

export function decodePdf417FromRgba(data: ArrayLike<number>, width: number, height: number): string | null {
  if (!width || !height) return null;
  let luminances = rgbaToLuminance(data, width, height);
  let currentWidth = width;
  let currentHeight = height;
  for (let turn = 0; turn < 4; turn++) {
    const text = decodeLuminance(luminances, currentWidth, currentHeight);
    if (text) return text;
    const rotated = rotateLuminance(luminances, currentWidth, currentHeight);
    luminances = rotated.data;
    currentWidth = rotated.width;
    currentHeight = rotated.height;
  }
  return null;
}

function loadBrowserImage(source: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Unable to read the license image'));
    image.src = source;
  });
}

export async function decodePdf417FromImageSource(source: string): Promise<string | null> {
  if (typeof document === 'undefined') return null;
  try {
    const image = await loadBrowserImage(source);
    const canvas = document.createElement('canvas');
    const max = 1600;
    const scale = Math.min(1, max / Math.max(image.naturalWidth || image.width, image.naturalHeight || image.height));
    canvas.width = Math.max(1, Math.round((image.naturalWidth || image.width) * scale));
    canvas.height = Math.max(1, Math.round((image.naturalHeight || image.height) * scale));
    const context = canvas.getContext('2d');
    if (!context) return null;
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
    return decodePdf417FromRgba(pixels.data, pixels.width, pixels.height);
  } catch {
    return null;
  }
}
