import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createError } from 'nitro/h3';
import { aamvaToLicenseReadResult, parseAamvaPdf417 } from '../../src/utils/aamvaPdf417';
import { hasUsableLicenseFields, parseDriverLicenseText, type LicenseReadResult } from '../../src/utils/licenseOcr';
import { decodePdf417FromImageBytes } from './pdf417Decode';
import { recognizeWithSharedTesseract } from './tesseractOcr';
import {
  callVisionChatCompletions,
  imageSize,
  rotateImageClockwise,
  shouldRotateSidewaysScan,
  visionApiKey,
  visionApiModel,
  visionApiUrl,
} from './vehicleLogSheetExtract';

export const MAX_LICENSE_BYTES = 10 * 1024 * 1024;
export const LICENSE_VISION_TIMEOUT_MS = 12_000;
export const LICENSE_WORKER_TIMEOUT_MS = 12_000;
export const LICENSE_IMAGE_MAX_DIMENSION = 1280;

export interface LicenseExtractResult extends LicenseReadResult {
  source: 'barcode' | 'ocr' | 'vision-worker' | 'vision-api';
  previewDataUrl?: string;
}

const LICENSE_VISION_PROMPT = `Read this driver's license or state ID. Return JSON only:
{"fullName":"","idNumber":"","idState":"","idType":"Driver License","address":"","dob":"","expDate":""}
Use a 2-letter idState. Empty string if unreadable.`;

function loadUnpdf() {
  const require = createRequire(import.meta.url);
  return require('unpdf') as typeof import('unpdf');
}

function detectKind(bytes: Buffer, fileName = '', contentType = '') {
  const name = fileName.toLowerCase();
  const type = contentType.toLowerCase();
  if (bytes.subarray(0, 5).toString() === '%PDF-' || name.endsWith('.pdf') || type.includes('pdf')) return 'pdf' as const;
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return 'jpeg' as const;
  if (bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png' as const;
  if (bytes.subarray(0, 4).toString() === 'RIFF' && bytes.subarray(8, 12).toString() === 'WEBP') return 'webp' as const;
  if (name.endsWith('.heic') || name.endsWith('.heif') || type.includes('heic') || type.includes('heif') || bytes.subarray(4, 12).toString().includes('ftyp')) return 'heic' as const;
  if (type.startsWith('image/') || bytes.length) return 'jpeg' as const;
  throw createError({ statusCode: 400, statusMessage: 'Upload a PDF or photo of the driver license.' });
}

async function convertHeicToJpeg(bytes: Buffer) {
  const directory = await mkdtemp(join(tmpdir(), 'license-scan-'));
  const input = join(directory, 'id.heic');
  const output = join(directory, 'id.jpg');
  try {
    await writeFile(input, bytes);
    await new Promise<void>((resolve, reject) => {
      const child = spawn('ffmpeg', ['-y', '-i', input, output], { stdio: 'ignore' });
      const timer = setTimeout(() => { child.kill('SIGKILL'); reject(new Error('HEIC conversion timed out')); }, 20000);
      child.once('error', (error) => { clearTimeout(timer); reject(error); });
      child.once('exit', (code) => { clearTimeout(timer); code === 0 ? resolve() : reject(new Error('Unable to convert HEIC photo')); });
    });
    return await readFile(output);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

async function renderPdfFirstPage(bytes: Buffer): Promise<Buffer> {
  const { getDocumentProxy, renderPageAsImage } = await loadUnpdf();
  const pdf = await getDocumentProxy(new Uint8Array(bytes), { isEvalSupported: false, disableFontFace: true });
  try {
    if (pdf.numPages < 1) throw createError({ statusCode: 400, statusMessage: 'The PDF did not contain a license page.' });
    const image = await renderPageAsImage(pdf, 1, { canvasImport: () => import('@napi-rs/canvas'), scale: 2 });
    return Buffer.from(image);
  } finally {
    await pdf.cleanup();
  }
}

function previewDataUrl(bytes: Buffer, mimeType: string) {
  return `data:${mimeType};base64,${bytes.toString('base64')}`;
}

function emptyResult(): LicenseExtractResult {
  return {
    fullName: '', idNumber: '', idState: '', idType: 'Driver License', address: '',
    confidence: 0, extractedRawText: '', fieldsExtractedCount: 0, status: 'UNREADABLE',
    missingFields: ['Full name', 'ID number', 'Issuing state', 'Address'], source: 'ocr',
  };
}

function fromBarcode(text: string): LicenseExtractResult | null {
  const parsed = parseAamvaPdf417(text);
  return parsed ? { ...aamvaToLicenseReadResult(parsed), source: 'barcode' } : null;
}

function score(result: LicenseExtractResult | LicenseReadResult | null) {
  return result?.fieldsExtractedCount ?? 0;
}

export function licenseReadIsUsable(result: LicenseExtractResult | LicenseReadResult | null | undefined) {
  return Boolean(result && (result.status === 'READ' || hasUsableLicenseFields(result)));
}

function usingXaiLicenseVision() {
  const url = visionApiUrl();
  return url.includes('x.ai') || url.includes('grok.com');
}

export function licenseVisionReasoningEffort(model = visionApiModel()) {
  if (!usingXaiLicenseVision()) return undefined;
  if (/^grok-4\.(3|5|6|7)/.test(model) || model.startsWith('grok-4.7')) return 'low' as const;
  return undefined;
}

export function licenseVisionRequestBody(bytes: Buffer, mimeType: string) {
  const model = visionApiModel();
  const reasoningEffort = licenseVisionReasoningEffort(model);
  return {
    model,
    temperature: 0,
    response_format: { type: 'json_object' as const },
    ...(reasoningEffort ? { reasoning_effort: reasoningEffort } : {}),
    messages: [{
      role: 'user' as const,
      content: [
        { type: 'text' as const, text: LICENSE_VISION_PROMPT },
        { type: 'image_url' as const, image_url: { url: `data:${mimeType};base64,${bytes.toString('base64')}`, detail: 'high' as const } },
      ],
    }],
  };
}

async function compactLicenseImage(bytes: Buffer): Promise<{ bytes: Buffer; mimeType: 'image/jpeg' }> {
  const { createCanvas, loadImage } = await import('@napi-rs/canvas');
  const image = await loadImage(bytes);
  const scale = Math.min(1, LICENSE_IMAGE_MAX_DIMENSION / Math.max(image.width, image.height));
  const canvas = createCanvas(Math.max(1, Math.round(image.width * scale)), Math.max(1, Math.round(image.height * scale)));
  const context = canvas.getContext('2d');
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return { bytes: canvas.toBuffer('image/jpeg', 84), mimeType: 'image/jpeg' };
}

async function ocrWithWorker(bytes: Buffer, mimeType: string): Promise<LicenseReadResult | null> {
  const workerUrl = (process.env.NITRO_VISION_WORKER_URL || 'http://vision-worker:8000').replace(/\/$/, '');
  try {
    const form = new FormData();
    form.set('purpose', 'license');
    form.set('image', new Blob([bytes], { type: mimeType }), `license.${mimeType.split('/')[1] || 'jpg'}`);
    const response = await fetch(`${workerUrl}/analyze`, { method: 'POST', body: form, signal: AbortSignal.timeout(LICENSE_WORKER_TIMEOUT_MS) });
    if (!response.ok) return null;
    const payload = await response.json() as { raw_text?: string };
    return parseDriverLicenseText(String(payload.raw_text || ''), 80);
  } catch {
    return null;
  }
}

async function ocrWithTesseract(bytes: Buffer): Promise<LicenseReadResult | null> {
  try {
    const result = await recognizeWithSharedTesseract(bytes);
    return parseDriverLicenseText(result.text, Math.round(result.confidence || 0));
  } catch {
    return null;
  }
}

async function readWithVisionApi(bytes: Buffer, mimeType: string): Promise<LicenseExtractResult | null> {
  const key = visionApiKey();
  if (!key) return null;
  try {
    const compact = await compactLicenseImage(bytes).catch(() => ({ bytes, mimeType }));
    const response = await callVisionChatCompletions(licenseVisionRequestBody(compact.bytes, compact.mimeType), LICENSE_VISION_TIMEOUT_MS);
    if (!response.ok) return null;
    const payload = await response.json() as { choices?: Array<{ message?: { content?: string } }> };
    const content = payload.choices?.[0]?.message?.content || '';
    const json = JSON.parse(content.match(/\{[\s\S]*\}/)?.[0] || '{}') as Record<string, string>;
    const address = json.address || [json.street, [json.city, [json.state || json.idState, json.zip].filter(Boolean).join(' ')].filter(Boolean).join(' ')].filter(Boolean).join(', ');
    const text = [
      json.idState, 'DRIVER LICENSE', json.fullName && `NAME ${json.fullName}`, json.idNumber && `DL ${json.idNumber}`,
      json.street, [json.city, json.state || json.idState, json.zip].filter(Boolean).join(' '),
      json.dob && `DOB ${json.dob}`, json.expDate && `EXP ${json.expDate}`,
    ].filter(Boolean).join('\n');
    const parsed = parseDriverLicenseText(text, 90);
    return {
      ...parsed,
      fullName: json.fullName || parsed.fullName,
      idNumber: json.idNumber || parsed.idNumber,
      idState: (json.idState || parsed.idState || '').toUpperCase(),
      address: address || parsed.address,
      dob: json.dob || parsed.dob,
      expDate: json.expDate || parsed.expDate,
      source: 'vision-api',
      extractedRawText: '',
    };
  } catch {
    return null;
  }
}

async function readOrientedImage(bytes: Buffer, mimeType: string): Promise<LicenseExtractResult> {
  const barcode = fromBarcode(await decodePdf417FromImageBytes(bytes) || '');
  if (licenseReadIsUsable(barcode)) return barcode!;

  let best: LicenseExtractResult = barcode ?? emptyResult();
  if (visionApiKey()) {
    const vision = await readWithVisionApi(bytes, mimeType);
    if (score(vision) > score(best)) best = vision!;
    if (licenseReadIsUsable(best)) return best;
  }
  const worker = await ocrWithWorker(bytes, mimeType);
  if (worker && score(worker) > score(best)) best = { ...worker, source: 'vision-worker', extractedRawText: '' };
  if (licenseReadIsUsable(best)) return best;
  const ocr = await ocrWithTesseract(bytes);
  if (ocr && score(ocr) > score(best)) best = { ...ocr, source: 'ocr', extractedRawText: '' };
  return best;
}

async function readImageWithRotation(bytes: Buffer, mimeType: string): Promise<LicenseExtractResult> {
  let oriented = bytes;
  try {
    const size = await imageSize(bytes);
    if (shouldRotateSidewaysScan(size.width, size.height)) oriented = await rotateImageClockwise(bytes);
  } catch { /* keep original orientation */ }

  const primary = await readOrientedImage(oriented, oriented === bytes ? mimeType : 'image/png');
  if (licenseReadIsUsable(primary)) return primary;

  // One extra orientation is enough for a sideways phone photo. Do not restack
  // PaddleOCR, Tesseract, and vision across three more rotations.
  if (primary.status !== 'UNREADABLE') return primary;
  try {
    const rotated = await rotateImageClockwise(oriented === bytes ? bytes : oriented);
    const retry = await readOrientedImage(rotated, 'image/png');
    if (score(retry) > score(primary) || licenseReadIsUsable(retry)) return retry;
  } catch { /* keep the first orientation */ }
  return primary;
}

export async function extractLicenseFromBarcodeText(raw: string): Promise<LicenseExtractResult> {
  return fromBarcode(raw) ?? emptyResult();
}

export async function extractLicenseFromUpload(input: { bytes: Buffer; fileName?: string; contentType?: string }): Promise<LicenseExtractResult> {
  if (!input.bytes.length || input.bytes.length > MAX_LICENSE_BYTES) {
    throw createError({ statusCode: 400, statusMessage: 'Upload a license PDF or photo of at most 10 MB.' });
  }
  const kind = detectKind(input.bytes, input.fileName, input.contentType);
  let imageBytes = input.bytes;
  let mimeType = kind === 'png' ? 'image/png' : kind === 'webp' ? 'image/webp' : 'image/jpeg';
  if (kind === 'pdf') {
    imageBytes = await renderPdfFirstPage(input.bytes);
    mimeType = 'image/png';
  } else if (kind === 'heic') {
    imageBytes = await convertHeicToJpeg(input.bytes);
    mimeType = 'image/jpeg';
  }
  const result = await readImageWithRotation(imageBytes, mimeType);
  return { ...result, extractedRawText: '', previewDataUrl: kind === 'pdf' ? previewDataUrl(imageBytes, mimeType) : undefined };
}

export function licenseScanLogSafe(result: LicenseExtractResult) {
  return { source: result.source, status: result.status, fieldsExtractedCount: result.fieldsExtractedCount };
}
