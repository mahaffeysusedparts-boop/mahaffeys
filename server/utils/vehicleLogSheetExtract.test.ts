import { describe, expect, it } from 'vitest';
import { logSheetVisionStatus, parseVehicleLogSheet, VISION_CONFIG_MESSAGE } from './vehicleLogSheetExtract';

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
    expect(VISION_CONFIG_MESSAGE).toContain('NITRO_VISION_API_KEY');
    expect(VISION_CONFIG_MESSAGE).toContain('NITRO_VISION_WORKER_URL');
  });
});
