import {
  isScaleReceiptPhotoLabel,
  parseScaleReceiptCrop,
  scaleReceiptCropCacheKey,
  scaleReceiptCropFromSettings,
  shouldZoomScaleReceiptPhoto,
  uploadFileNameFromHeaders,
  type ScaleReceiptCrop,
} from '@/utils/scaleReceiptCrop';
import { cropScaleReceiptImage, currentScaleReceiptCrop } from '@/utils/scaleReceiptPhoto';

const RECEIPT_CARD_SELECTOR = '.printable-receipt-card';
const RECEIPT_PRINT_HEIGHT_PX = 10 * 96;
const PRINT_IMAGE_MAX_DIMENSION = 560;
const PRINT_IMAGE_QUALITY = 0.76;

export function collectPrintStyles(): string {
  const styles: string[] = [];
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      // Base rules and CSS variables are required to preserve receipt styling.
      styles.push(Array.from(sheet.cssRules, rule => rule.cssText).join('\n'));
    } catch {
      // Cross-origin stylesheets cannot be read by the browser.
    }
  }
  return styles.join('\n');
}

function printSourceForImage(image: HTMLImageElement): string {
  return image.dataset.printSrc || image.currentSrc || image.src;
}

function cropForPrintImage(image: HTMLImageElement, fileName: string | null): ScaleReceiptCrop | null {
  const marked = parseScaleReceiptCrop(image.dataset.receiptCrop);
  if (!isScaleReceiptPhotoLabel(image.alt)) return null;
  if (!marked && !shouldZoomScaleReceiptPhoto(image.alt, fileName)) return null;
  try {
    return currentScaleReceiptCrop();
  } catch {
    return marked ?? scaleReceiptCropFromSettings(null);
  }
}

async function embedPrintImage(image: HTMLImageElement, source: string): Promise<string> {
  // Filename is only known after download. Crop H-Shed scale photos here so
  // browser print and CUPS both receive the zoomed receipt image.
  const url = new URL(source, window.location.href);
  const response = await fetch(url.href, {
    credentials: url.origin === window.location.origin ? 'include' : 'omit',
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error('Photo download failed');
  const fileName = uploadFileNameFromHeaders(response.headers);
  const crop = cropForPrintImage(image, fileName);
  const blob = await response.blob();
  const objectUrl = URL.createObjectURL(blob);
  try {
    const decoded = new Image();
    decoded.src = objectUrl;
    await decoded.decode();
    if (crop) {
      return cropScaleReceiptImage(decoded, crop, PRINT_IMAGE_MAX_DIMENSION, PRINT_IMAGE_QUALITY, decoded.naturalWidth, decoded.naturalHeight);
    }
    const scale = Math.min(1, PRINT_IMAGE_MAX_DIMENSION / Math.max(decoded.naturalWidth, decoded.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(decoded.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(decoded.naturalHeight * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Photo preparation is unavailable');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(decoded, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', PRINT_IMAGE_QUALITY);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

async function waitForImages(root: HTMLElement) {
  await Promise.all(Array.from(root.querySelectorAll('img')).map(async image => {
    if (image.complete && image.naturalWidth > 0) return;
    await image.decode().catch(() => undefined);
  }));
}

async function measureReceiptScales(root: HTMLElement): Promise<number[]> {
  if (!root.querySelector(RECEIPT_CARD_SELECTOR)) return [];
  const sandbox = document.createElement('iframe');
  sandbox.setAttribute('aria-hidden', 'true');
  sandbox.tabIndex = -1;
  sandbox.style.cssText = 'position:fixed;left:-10000px;top:0;width:7.5in;height:10in;visibility:hidden;pointer-events:none;border:0';
  document.body.appendChild(sandbox);
  try {
    const frameDocument = sandbox.contentDocument!;
    // Match the standards-mode document used by both printer renderers.
    frameDocument.open();
    frameDocument.write('<!doctype html><html><head></head><body></body></html>');
    frameDocument.close();
    const style = frameDocument.createElement('style');
    // Measure with the actual print rules, not the screen dialog layout.
    style.textContent = collectPrintStyles().replace(/@media print/g, '@media all');
    frameDocument.head.appendChild(style);
    const measured = frameDocument.importNode(root, true) as HTMLElement;
    frameDocument.body.appendChild(measured);
    const cards = Array.from(measured.querySelectorAll<HTMLElement>(RECEIPT_CARD_SELECTOR));
    cards.forEach(card => {
      card.style.setProperty('zoom', '1', 'important');
      card.style.setProperty('min-height', '0', 'important');
      card.style.setProperty('max-height', 'none', 'important');
    });
    await waitForImages(measured);
    await frameDocument.fonts.ready;
    return cards.map(card => {
      const targetHeight = RECEIPT_PRINT_HEIGHT_PX - 4;
      let scale = 1;
      // Zoom can change text wrapping through fractional-pixel rounding.
      // Recheck the scaled layout rather than assuming linear height alone.
      for (let attempt = 0; attempt < 5; attempt++) {
        const height = Math.max(card.getBoundingClientRect().height, 1);
        if (height <= targetHeight) break;
        scale = Math.floor(scale * targetHeight / height * 1000) / 1000;
        card.style.setProperty('zoom', String(scale), 'important');
      }
      return scale;
    });
  } finally {
    sandbox.remove();
  }
}

function applyReceiptScales(root: HTMLElement, scales: number[]) {
  if (!scales.length) return;
  Array.from(root.querySelectorAll<HTMLElement>(RECEIPT_CARD_SELECTOR)).forEach((card, index) => {
    const scale = scales[index] ?? 1;
    card.style.setProperty('--receipt-print-scale', scale.toFixed(3));
  });
}

export async function preparePrintDocument(root: HTMLElement): Promise<string> {
  const copy = root.cloneNode(true) as HTMLElement;
  const embedded = new Map<string, Promise<string>>();
  const originals = Array.from(root.querySelectorAll('img'));
  const images = Array.from(copy.querySelectorAll('img'));
  await Promise.all(images.map(async (image, index) => {
    const original = originals[index];
    const source = printSourceForImage(original);
    const cacheKey = `${scaleReceiptCropCacheKey(source, parseScaleReceiptCrop(original.dataset.receiptCrop))}|${original.alt}`;
    try {
      if (!embedded.has(cacheKey)) embedded.set(cacheKey, embedPrintImage(original, source));
      image.src = await embedded.get(cacheKey)!;
      image.removeAttribute('srcset');
      image.removeAttribute('sizes');
      image.loading = 'eager';
    } catch {
      throw new Error(`Could not prepare photo "${original.alt || 'attached image'}". The print job was not sent. Check that the photo is available and try again.`);
    }
  }));
  applyReceiptScales(copy, await measureReceiptScales(copy));
  return copy.outerHTML;
}

export async function printBrowserDocument(root: HTMLElement): Promise<void> {
  const html = await preparePrintDocument(root);
  const prepared = new DOMParser().parseFromString(html, 'text/html');
  const sources = Array.from(prepared.querySelectorAll('img'));
  const preparedCards = Array.from(prepared.querySelectorAll<HTMLElement>(RECEIPT_CARD_SELECTOR));
  const images = Array.from(root.querySelectorAll('img'));
  const cards = Array.from(root.querySelectorAll<HTMLElement>(RECEIPT_CARD_SELECTOR));
  const attributes = images.map(image => ({
    src: image.getAttribute('src'), srcset: image.getAttribute('srcset'), sizes: image.getAttribute('sizes'),
  }));
  const cardStyles = cards.map(card => card.getAttribute('style'));
  try {
    await Promise.all(images.map(async (image, index) => {
      image.removeAttribute('srcset');
      image.removeAttribute('sizes');
      image.src = sources[index].src;
      await image.decode();
    }));
    cards.forEach((card, index) => {
      const scale = preparedCards[index]?.style.getPropertyValue('--receipt-print-scale');
      if (scale) card.style.setProperty('--receipt-print-scale', scale);
    });
    window.print();
  } finally {
    images.forEach((image, index) => {
      for (const [name, value] of Object.entries(attributes[index])) {
        if (value === null) image.removeAttribute(name);
        else image.setAttribute(name, value);
      }
    });
    cards.forEach((card, index) => {
      const style = cardStyles[index];
      if (style === null) card.removeAttribute('style');
      else card.setAttribute('style', style);
    });
  }
}
