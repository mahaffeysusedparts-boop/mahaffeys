import { describe, expect, it } from 'vitest';
import { createCanvas } from '@napi-rs/canvas';
import {
  logSheetVisionStatus,
  parseVehicleLogSheet,
  rotateImageClockwise,
  shouldRotateSidewaysScan,
  visionApiKey,
  visionApiModel,
  visionApiUrl,
  visionChatCompletionsUrl,
  VISION_CONFIG_MESSAGE,
  VISION_PROMPT,
} from './vehicleLogSheetExtract';

function makeTextPdf(lines: string[]) {
  const content = lines.map((line, index) => `BT /F1 12 Tf 40 ${740 - index * 18} Td (${line.replace(/[()\\]/g, '')}) Tj ET`).join('\n');
  const objects = [
    '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n',
    '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n',
    '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj\n',
    `4 0 obj << /Length ${content.length} >> stream\n${content}\nendstream endobj\n`,
    '5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n',
  ];
  let offset = 9;
  const offsets = [0];
  let body = '%PDF-1.4\n';
  for (const object of objects) {
    offsets.push(offset);
    body += object;
    offset += object.length;
  }
  const xref = `xref\n0 6\n0000000000 65535 f \n${offsets.slice(1).map((value) => `${String(value).padStart(10, '0')} 00000 n `).join('\n')}\n`;
  return Buffer.from(`${body}${xref}trailer << /Size 6 /Root 1 0 R >>\nstartxref\n${offset}\n%%EOF\n`);
}

describe('log sheet extraction', () => {
  it('reads a text-based PDF without a vision API key', async () => {
    const previous = { key: process.env.NITRO_VISION_API_KEY, openai: process.env.OPENAI_API_KEY, xai: process.env.XAI_API_KEY };
    delete process.env.NITRO_VISION_API_KEY;
    delete process.env.OPENAI_API_KEY;
    delete process.env.XAI_API_KEY;
    try {
      const bytes = makeTextPdf([
        'Stock Date Year Make Model VIN Cond Seller Paid',
        '1042  3/12/26  2008 Ford F-150  A10291  Yard  Vance Towing  Cash',
        '1043  3/13/26  2011 Toyota Camry  BU2091  Hold  Decatur Tow  Check',
      ]);
      const result = await parseVehicleLogSheet({ fileName: 'log.pdf', bytes, existingStockNumbers: ['1000'] });
      expect(result.source).toBe('text-pdf');
      expect(result.rows.map((row) => row.stockNumber)).toEqual(['1042', '1043']);
      expect(result.rows[1].condition).toBe('hold');
    } finally {
      if (previous.key) process.env.NITRO_VISION_API_KEY = previous.key;
      if (previous.openai) process.env.OPENAI_API_KEY = previous.openai;
      if (previous.xai) process.env.XAI_API_KEY = previous.xai;
    }
  });

  it('explains which vision setting is needed when a photo cannot be read', async () => {
    const status = logSheetVisionStatus();
    expect(status.envVars).toContain('NITRO_VISION_API_KEY');
    expect(status.envVars).toContain('XAI_API_KEY');
    expect(VISION_CONFIG_MESSAGE).toContain('NITRO_VISION_API_KEY');
    expect(VISION_CONFIG_MESSAGE).toContain('NITRO_VISION_WORKER_URL');
    expect(VISION_PROMPT).toContain('STICKER#');
    expect(VISION_PROMPT).toContain('Yard/Front/Crush/Hold'.replace('Yard/Front/Crush/Hold', 'yard, front, crush, or hold'));
  });

  it('defaults xAI and OpenAI vision providers from their API keys', () => {
    const previous = {
      nitro: process.env.NITRO_VISION_API_KEY,
      xai: process.env.XAI_API_KEY,
      openai: process.env.OPENAI_API_KEY,
      url: process.env.NITRO_VISION_API_URL,
      model: process.env.NITRO_VISION_MODEL,
      xaiModel: process.env.XAI_VISION_MODEL,
    };
    delete process.env.NITRO_VISION_API_KEY;
    delete process.env.NITRO_VISION_API_URL;
    delete process.env.NITRO_VISION_MODEL;
    delete process.env.XAI_VISION_MODEL;
    process.env.XAI_API_KEY = 'xai-test-key';
    delete process.env.OPENAI_API_KEY;
    expect(visionApiKey()).toBe('xai-test-key');
    expect(visionApiUrl()).toBe('https://api.x.ai/v1');
    expect(visionChatCompletionsUrl()).toBe('https://api.x.ai/v1/chat/completions');
    expect(visionApiModel()).toBe('grok-4.7');
    process.env.XAI_VISION_MODEL = 'grok-4.7-latest';
    expect(visionApiModel()).toBe('grok-4.7-latest');
    delete process.env.XAI_API_KEY;
    process.env.OPENAI_API_KEY = 'openai-test-key';
    expect(visionApiKey()).toBe('openai-test-key');
    expect(visionApiUrl()).toBe('https://api.openai.com/v1');
    expect(visionApiModel()).toBe('gpt-4o-mini');
    if (previous.nitro) process.env.NITRO_VISION_API_KEY = previous.nitro; else delete process.env.NITRO_VISION_API_KEY;
    if (previous.xai) process.env.XAI_API_KEY = previous.xai; else delete process.env.XAI_API_KEY;
    if (previous.openai) process.env.OPENAI_API_KEY = previous.openai; else delete process.env.OPENAI_API_KEY;
    if (previous.url) process.env.NITRO_VISION_API_URL = previous.url; else delete process.env.NITRO_VISION_API_URL;
    if (previous.model) process.env.NITRO_VISION_MODEL = previous.model; else delete process.env.NITRO_VISION_MODEL;
    if (previous.xaiModel) process.env.XAI_VISION_MODEL = previous.xaiModel; else delete process.env.XAI_VISION_MODEL;
  });

  it('strips CRLF and surrounding whitespace from vision API keys before Authorization headers', () => {
    const previous = {
      nitro: process.env.NITRO_VISION_API_KEY,
      xai: process.env.XAI_API_KEY,
      openai: process.env.OPENAI_API_KEY,
    };
    delete process.env.NITRO_VISION_API_KEY;
    delete process.env.OPENAI_API_KEY;
    process.env.XAI_API_KEY = '  xai-test-key\r\n';
    expect(visionApiKey()).toBe('xai-test-key');
    expect(() => new Headers({ Authorization: `Bearer ${visionApiKey()}` })).not.toThrow();
    process.env.XAI_API_KEY = 'xai\r\ntest-key';
    expect(visionApiKey()).toBe('xaitest-key');
    process.env.NITRO_VISION_API_KEY = 'nitro-key\n';
    process.env.OPENAI_API_KEY = 'openai-key\r\n';
    expect(visionApiKey()).toBe('nitro-key');
    if (previous.nitro) process.env.NITRO_VISION_API_KEY = previous.nitro; else delete process.env.NITRO_VISION_API_KEY;
    if (previous.xai) process.env.XAI_API_KEY = previous.xai; else delete process.env.XAI_API_KEY;
    if (previous.openai) process.env.OPENAI_API_KEY = previous.openai; else delete process.env.OPENAI_API_KEY;
  });

  it('detects and rotates sideways portrait scans of landscape sheets', async () => {
    expect(shouldRotateSidewaysScan(800, 1200)).toBe(true);
    expect(shouldRotateSidewaysScan(1200, 800)).toBe(false);
    const canvas = createCanvas(40, 80);
    const rotated = await rotateImageClockwise(canvas.toBuffer('image/png'));
    const { loadImage } = await import('@napi-rs/canvas');
    const image = await loadImage(rotated);
    expect(image.width).toBe(80);
    expect(image.height).toBe(40);
  });
});

