import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createError } from 'nitro/h3';
import {
  applyDuplicateFlags,
  extractJsonObject,
  parseLogSheetLines,
  parseVisionLogSheetPayload,
  scoreParsedLogSheetRows,
} from '../../src/utils/vehicleLogSheet';
import type { LogSheetParseResult, LogSheetVisionStatus, ParsedLogSheetRow } from '../../src/types/vehicleLogSheet';
import { recognizeWithTesseract } from './tesseractOcr';

export const MAX_LOG_SHEET_BYTES = 15 * 1024 * 1024;
export const MAX_LOG_SHEET_PAGES = 20;
const MIN_TEXT_CHARS = 40;
export const DEFAULT_XAI_VISION_MODEL = 'grok-4.7';

export const VISION_CONFIG_MESSAGE = 'Handwritten or scanned log sheets need a vision reader. Set NITRO_VISION_API_KEY (optional NITRO_VISION_API_URL and NITRO_VISION_MODEL) for a vision API, or keep the yard vision worker available at NITRO_VISION_WORKER_URL. Text-based PDFs can still be read without a key.';

type PageImage = { page: number; bytes: Buffer; mimeType: 'image/png' | 'image/jpeg' | 'image/webp' };

export type LogSheetParseProgress = {
  processedPages: number;
  totalPages: number;
  stage: string;
};

export function sanitizeApiKey(value: string | undefined) {
  return String(value || '').replace(/[\r\n]+/g, '').trim();
}

function envValue(name: string) {
  return sanitizeApiKey(process.env[name]);
}

export function visionApiKey() {
  return envValue('NITRO_VISION_API_KEY') || envValue('XAI_API_KEY') || envValue('OPENAI_API_KEY');
}

export function usingXaiVision() {
  return Boolean(envValue('XAI_API_KEY')) && !envValue('NITRO_VISION_API_KEY');
}

export function visionApiUrl() {
  if (envValue('NITRO_VISION_API_URL')) return envValue('NITRO_VISION_API_URL').replace(/\/$/, '');
  if (usingXaiVision() || visionApiUrlLooksLikeXai()) return 'https://api.x.ai/v1';
  return 'https://api.openai.com/v1';
}

function visionApiUrlLooksLikeXai() {
  return Boolean(envValue('XAI_API_KEY')) && !envValue('OPENAI_API_KEY') && !envValue('NITRO_VISION_API_KEY');
}

export function visionApiModel() {
  if (envValue('NITRO_VISION_MODEL')) return envValue('NITRO_VISION_MODEL');
  if (visionApiUrl().includes('x.ai')) return envValue('XAI_VISION_MODEL') || DEFAULT_XAI_VISION_MODEL;
  return 'gpt-4o-mini';
}

export function visionChatCompletionsUrl() {
  return `${visionApiUrl()}/chat/completions`;
}

function visionErrorTelemetry(error: unknown) {
  if (!error || typeof error !== 'object') return { message: String(error || 'Vision API request failed') };
  const value = error as { message?: unknown; code?: unknown; name?: unknown; cause?: { code?: unknown; message?: unknown } };
  const message = typeof value.message === 'string' && value.message.trim()
    ? value.message
    : typeof value.cause?.message === 'string' ? value.cause.message
      : typeof value.name === 'string' ? value.name
        : 'Vision API request failed';
  const code = typeof value.code === 'string' || typeof value.code === 'number'
    ? String(value.code)
    : typeof value.cause?.code === 'string' || typeof value.cause?.code === 'number'
      ? String(value.cause.code)
      : undefined;
  return code ? { message, code } : { message };
}

export async function callVisionChatCompletions(body: unknown, timeoutMs: number) {
  const key = visionApiKey();
  if (!key) throw missingVisionError();
  const model = visionApiModel();
  const started = Date.now();
  try {
    const response = await fetch(visionChatCompletionsUrl(), {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    console.info('Vision API call', { model, status: response.status, elapsedMs: Date.now() - started });
    return response;
  } catch (error) {
    console.info('Vision API call failed', { model, elapsedMs: Date.now() - started, ...visionErrorTelemetry(error) });
    throw error;
  }
}

export function logSheetVisionStatus(): LogSheetVisionStatus {
  const visionApiConfigured = Boolean(visionApiKey());
  const visionWorkerConfigured = Boolean((process.env.NITRO_VISION_WORKER_URL || 'http://vision-worker:8000').trim());
  return {
    ready: true,
    textPdfReady: true,
    visionApiConfigured,
    visionWorkerConfigured,
    ocrFallbackReady: true,
    envVars: ['NITRO_VISION_API_KEY', 'XAI_API_KEY', 'OPENAI_API_KEY', 'NITRO_VISION_API_URL', 'NITRO_VISION_MODEL', 'XAI_VISION_MODEL', 'NITRO_VISION_WORKER_URL'],
    message: visionApiConfigured
      ? `Vision API ready (${visionApiModel()} at ${visionChatCompletionsUrl()}). Scanned PDFs and photos will be read with that model.`
      : `No NITRO_VISION_API_KEY, XAI_API_KEY, or OPENAI_API_KEY is set. Text PDFs still work. Scanned sheets will try the local vision worker (${process.env.NITRO_VISION_WORKER_URL || 'http://vision-worker:8000'}) and then on-server OCR.`,
  };
}

function missingVisionError() {
  return createError({ statusCode: 503, statusMessage: VISION_CONFIG_MESSAGE });
}

function detectKind(bytes: Buffer, fileName: string, contentType = '') {
  const name = fileName.toLowerCase();
  const type = contentType.toLowerCase();
  if (bytes.subarray(0, 5).toString() === '%PDF-' || name.endsWith('.pdf') || type.includes('pdf')) return 'pdf' as const;
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return 'jpeg' as const;
  if (bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png' as const;
  if (bytes.subarray(0, 4).toString() === 'RIFF' && bytes.subarray(8, 12).toString() === 'WEBP') return 'webp' as const;
  if (name.endsWith('.heic') || name.endsWith('.heif') || type.includes('heic') || type.includes('heif') || bytes.subarray(4, 12).toString().includes('ftyp')) return 'heic' as const;
  if (type.startsWith('image/')) return 'jpeg' as const;
  throw createError({ statusCode: 400, statusMessage: 'Upload a PDF, JPG, PNG, WebP, or HEIC photo of the paper log sheet.' });
}

async function convertHeicToJpeg(bytes: Buffer) {
  const directory = await mkdtemp(join(tmpdir(), 'log-sheet-'));
  const input = join(directory, 'sheet.heic');
  const output = join(directory, 'sheet.jpg');
  try {
    await writeFile(input, bytes);
    await new Promise<void>((resolve, reject) => {
      const child = spawn('ffmpeg', ['-y', '-i', input, output], { stdio: 'ignore' });
      const timer = setTimeout(() => { child.kill('SIGKILL'); reject(new Error('HEIC conversion timed out')); }, 20000);
      child.once('error', (error) => { clearTimeout(timer); reject(error); });
      child.once('exit', (code) => { clearTimeout(timer); code === 0 ? resolve() : reject(new Error('Unable to convert HEIC photo')); });
    });
    return await readFile(output);
  } catch {
    throw createError({ statusCode: 400, statusMessage: 'This HEIC photo could not be converted. Save it as JPG or PNG and upload again.' });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

function loadUnpdf() {
  const require = createRequire(import.meta.url);
  return require('unpdf') as typeof import('unpdf');
}

async function extractPdfText(bytes: Buffer) {
  const { getDocumentProxy, extractText } = await loadUnpdf();
  const pdf = await getDocumentProxy(new Uint8Array(bytes), { isEvalSupported: false, disableFontFace: true, maxImageSize: 0, useSystemFonts: false });
  try {
    if (pdf.numPages > MAX_LOG_SHEET_PAGES) throw createError({ statusCode: 400, statusMessage: `PDF exceeds the ${MAX_LOG_SHEET_PAGES}-page limit. Split the scan and upload again.` });
    const extracted = await extractText(pdf, { mergePages: false });
    const pages = Array.isArray(extracted.text) ? extracted.text : [String(extracted.text || '')];
    const lines = pages.flatMap((text, index) => String(text).split(/\r?\n/).map((line) => ({ page: index + 1, text: line.trim() })).filter((line) => line.text));
    const charCount = lines.reduce((sum, line) => sum + line.text.replace(/\s+/g, '').length, 0);
    return { pageCount: pdf.numPages, lines, charCount };
  } finally {
    await pdf.cleanup();
  }
}

async function renderPdfPages(bytes: Buffer): Promise<PageImage[]> {
  const { getDocumentProxy, renderPageAsImage } = await loadUnpdf();
  const pdf = await getDocumentProxy(new Uint8Array(bytes), { isEvalSupported: false, disableFontFace: true });
  try {
    if (pdf.numPages > MAX_LOG_SHEET_PAGES) throw createError({ statusCode: 400, statusMessage: `PDF exceeds the ${MAX_LOG_SHEET_PAGES}-page limit. Split the scan and upload again.` });
    const pages: PageImage[] = [];
    for (let page = 1; page <= pdf.numPages; page++) {
      const image = await renderPageAsImage(pdf, page, { canvasImport: () => import('@napi-rs/canvas'), scale: 2 });
      pages.push({ page, bytes: Buffer.from(image), mimeType: 'image/png' });
    }
    return pages;
  } finally {
    await pdf.cleanup();
  }
}

export const VISION_PROMPT = `You are reading Mahaffey's handwritten or printed paper vehicle inventory log sheet.
The printed columns are exactly: STICKER#, DATE (MM-DD-YY), YR, MAKE/MODEL, VIN (6), CONDITION, PUR FROM, PYMT CASH/CHK.
The scan may be rotated 90 degrees counterclockwise, with headers running vertically along the left edge. Read the sheet in the orientation where those headers are upright.
Return JSON only, no markdown:
{"rows":[{"stockNumber":"","dateIn":"","year":0,"make":"","model":"","vinLast6":"","condition":"yard|front|crush|hold|","seller":"","paymentMethod":"","confidence":0.0,"fieldConfidence":{"stockNumber":0.0,"dateIn":0.0,"year":0.0,"make":0.0,"model":0.0,"vinLast6":0.0,"condition":0.0,"seller":0.0,"paymentMethod":0.0}}]}
Rules:
- stockNumber is STICKER#.
- dateIn should be YYYY-MM-DD when readable. DATE is usually MM-DD-YY.
- YR is often 2 digits: 89=1989, 77=1977, 00=2000, 17=2017.
- MAKE/MODEL may omit the make (F-150 = Ford F-150, Transit Connect = Ford Transit Connect), reverse order (S10 Chevy = Chevrolet S10), be make-only (Buick), or contain typos (Catillac = Cadillac).
- vinLast6 is VIN (6). N/A or blank is allowed; return an empty string.
- condition must be yard, front, crush, or hold. If CONDITION is blank, return "".
- seller is PUR FROM.
- paymentMethod is free text from PYMT CASH/CHK. Keep values like CK, CK 1734, BB, Free, Shannon, or blank exactly.
- Use confidence 0-1. If handwriting is unclear, still guess but lower the confidence.
- Skip blank lines and the printed header row. Extract EVERY vehicle row.`;

async function readWithVisionApi(image: PageImage): Promise<ParsedLogSheetRow[]> {
  const response = await callVisionChatCompletions({
    model: visionApiModel(),
    temperature: 0,
    response_format: { type: 'json_object' },
    messages: [{
      role: 'user',
      content: [
        { type: 'text', text: VISION_PROMPT },
        { type: 'image_url', image_url: { url: `data:${image.mimeType};base64,${image.bytes.toString('base64')}` } },
      ],
    }],
  }, 60_000);
  if (!response.ok) throw createError({ statusCode: 502, statusMessage: `Vision API request failed (${response.status}). Check NITRO_VISION_API_KEY, NITRO_VISION_API_URL, and NITRO_VISION_MODEL.` });
  const payload = await response.json() as { choices?: Array<{ message?: { content?: string } }> };
  const content = payload.choices?.[0]?.message?.content || '';
  const parsed = extractJsonObject(content);
  const rows = parseVisionLogSheetPayload(parsed, image.page);
  if (rows.length) return rows;
  return parseLogSheetLines(content.split(/\r?\n/).map((text) => ({ page: image.page, text })));
}

async function readWithVisionWorker(image: PageImage): Promise<ParsedLogSheetRow[]> {
  const workerUrl = (process.env.NITRO_VISION_WORKER_URL || 'http://vision-worker:8000').replace(/\/$/, '');
  const form = new FormData();
  form.set('purpose', 'vehicle');
  form.set('image', new Blob([image.bytes], { type: image.mimeType }), `page-${image.page}.${image.mimeType.split('/')[1]}`);
  const response = await fetch(`${workerUrl}/analyze`, { method: 'POST', body: form, signal: AbortSignal.timeout(45_000) });
  if (!response.ok) throw new Error('Vision worker unavailable');
  const result = await response.json() as { raw_text?: string };
  return parseLogSheetLines(String(result.raw_text || '').split(/\r?\n/).map((text) => ({ page: image.page, text })));
}

async function readWithTesseract(image: PageImage): Promise<ParsedLogSheetRow[]> {
  const result = await recognizeWithTesseract(image.bytes);
  return parseLogSheetLines(result.text.split(/\r?\n/).map((text) => ({ page: image.page, text })));
}

export async function imageSize(bytes: Buffer) {
  const { loadImage } = await import('@napi-rs/canvas');
  const image = await loadImage(bytes);
  return { width: image.width, height: image.height };
}

export function shouldRotateSidewaysScan(width: number, height: number) {
  return height > width * 1.05;
}

export async function rotateImageClockwise(bytes: Buffer): Promise<Buffer> {
  const { createCanvas, loadImage } = await import('@napi-rs/canvas');
  const image = await loadImage(bytes);
  const canvas = createCanvas(image.height, image.width);
  const context = canvas.getContext('2d');
  context.translate(canvas.width, 0);
  context.rotate(Math.PI / 2);
  context.drawImage(image, 0, 0);
  return canvas.toBuffer('image/png');
}

async function orientLogSheetImage(image: PageImage): Promise<PageImage> {
  try {
    const size = await imageSize(image.bytes);
    if (!shouldRotateSidewaysScan(size.width, size.height)) return image;
    return { ...image, bytes: await rotateImageClockwise(image.bytes), mimeType: 'image/png' };
  } catch {
    return image;
  }
}

async function readOrientedImage(image: PageImage): Promise<{ rows: ParsedLogSheetRow[]; source: LogSheetParseResult['source'] }> {
  if (visionApiKey()) {
    try { return { rows: await readWithVisionApi(image), source: 'vision-api' }; }
    catch (error) {
      if (error && typeof error === 'object' && 'statusCode' in error) throw error;
    }
  }
  try {
    const rows = await readWithVisionWorker(image);
    if (rows.length) return { rows, source: 'vision-worker' };
  } catch { /* try local OCR next */ }
  try {
    const rows = await readWithTesseract(image);
    if (rows.length) return { rows, source: 'ocr' };
  } catch { /* handled below */ }
  return { rows: [], source: visionApiKey() ? 'vision-api' : 'ocr' };
}

async function readPageImage(image: PageImage): Promise<{ rows: ParsedLogSheetRow[]; source: LogSheetParseResult['source'] }> {
  const oriented = await orientLogSheetImage(image);
  const primary = await readOrientedImage(oriented);
  if (scoreParsedLogSheetRows(primary.rows) > 0) return primary;
  if (oriented.bytes !== image.bytes) {
    const original = await readOrientedImage(image);
    if (scoreParsedLogSheetRows(original.rows) > scoreParsedLogSheetRows(primary.rows)) return original;
  } else {
    try {
      const rotated = { ...image, bytes: await rotateImageClockwise(image.bytes), mimeType: 'image/png' as const };
      const alternate = await readOrientedImage(rotated);
      if (scoreParsedLogSheetRows(alternate.rows) > scoreParsedLogSheetRows(primary.rows)) return alternate;
    } catch { /* keep the first orientation */ }
  }
  if (primary.rows.length) return primary;
  if (!visionApiKey()) throw missingVisionError();
  throw createError({ statusCode: 422, statusMessage: 'The sheet could not be read. Try a clearer photo, or enter the rows manually after upload.' });
}

function reportProgress(onProgress: ((progress: LogSheetParseProgress) => void) | undefined, progress: LogSheetParseProgress) {
  onProgress?.(progress);
}

export async function parseVehicleLogSheet(input: { fileName: string; bytes: Buffer; contentType?: string; existingStockNumbers: string[]; onProgress?: (progress: LogSheetParseProgress) => void }): Promise<LogSheetParseResult> {
  if (!input.bytes.length || input.bytes.length > MAX_LOG_SHEET_BYTES) throw createError({ statusCode: 400, statusMessage: 'Upload a log sheet of at most 15 MB.' });
  const kind = detectKind(input.bytes, input.fileName, input.contentType);
  const warnings: string[] = [];
  let pageCount = 1;
  let source: LogSheetParseResult['source'] = 'text-pdf';
  let rows: ParsedLogSheetRow[] = [];
  reportProgress(input.onProgress, { processedPages: 0, totalPages: 1, stage: 'validating' });

  if (kind === 'pdf') {
    reportProgress(input.onProgress, { processedPages: 0, totalPages: 1, stage: 'extracting-text' });
    const text = await extractPdfText(input.bytes);
    pageCount = text.pageCount;
    reportProgress(input.onProgress, { processedPages: 0, totalPages: pageCount, stage: 'extracting-text' });
    if (text.charCount >= MIN_TEXT_CHARS) {
      rows = parseLogSheetLines(text.lines);
      source = 'text-pdf';
      if (!rows.length) warnings.push('The PDF had text, but no vehicle rows were recognized. Review the original and add rows if needed.');
      else reportProgress(input.onProgress, { processedPages: pageCount, totalPages: pageCount, stage: 'extracting-text' });
    }
    if (!rows.length) {
      reportProgress(input.onProgress, { processedPages: 0, totalPages: pageCount, stage: 'rendering-pages' });
      const pages = await renderPdfPages(input.bytes);
      pageCount = pages.length;
      const collected: ParsedLogSheetRow[] = [];
      for (const [index, page] of pages.entries()) {
        reportProgress(input.onProgress, { processedPages: index, totalPages: pageCount, stage: 'reading-pages' });
        const result = await readPageImage(page);
        source = result.source;
        collected.push(...result.rows);
        reportProgress(input.onProgress, { processedPages: index + 1, totalPages: pageCount, stage: 'reading-pages' });
      }
      rows = collected;
      warnings.push('This PDF looked scanned or handwritten, so each page was read as an image.');
    }
  } else {
    let imageBytes = input.bytes;
    let mimeType: PageImage['mimeType'] = kind === 'png' ? 'image/png' : kind === 'webp' ? 'image/webp' : 'image/jpeg';
    if (kind === 'heic') {
      reportProgress(input.onProgress, { processedPages: 0, totalPages: 1, stage: 'converting-heic' });
      imageBytes = await convertHeicToJpeg(input.bytes);
      mimeType = 'image/jpeg';
    }
    reportProgress(input.onProgress, { processedPages: 0, totalPages: 1, stage: 'reading-pages' });
    const result = await readPageImage({ page: 1, bytes: imageBytes, mimeType });
    rows = result.rows;
    source = result.source;
    reportProgress(input.onProgress, { processedPages: 1, totalPages: 1, stage: 'reading-pages' });
  }

  reportProgress(input.onProgress, { processedPages: pageCount, totalPages: pageCount, stage: 'reviewing' });
  const reviewed = applyDuplicateFlags(rows, input.existingStockNumbers);
  if (!reviewed.length) warnings.push('No vehicle rows were found. Add rows manually or upload a clearer sheet.');
  if (reviewed.some((row) => row.flags.length)) warnings.push('Some rows need review because handwriting was unclear, required fields are missing, or a stock number is duplicated.');
  return { fileName: input.fileName.slice(0, 200), pageCount, source, rows: reviewed, warnings, existingStockNumbers: input.existingStockNumbers };
}
