import { describe, expect, it } from 'vitest';
import { previewPdfUpload } from './pdfPreview';

describe('scrap permit PDF preview', () => {
  it('rejects a non-PDF upload', async () => {
    await expect(previewPdfUpload({
      bytes: Buffer.from('not-a-pdf'),
      fileName: 'permit.jpg',
      contentType: 'image/jpeg',
    })).rejects.toMatchObject({ statusCode: 415 });
  });

  it('rejects an empty file', async () => {
    await expect(previewPdfUpload({
      bytes: Buffer.alloc(0),
      fileName: 'permit.pdf',
      contentType: 'application/pdf',
    })).rejects.toMatchObject({ statusCode: 400 });
  });
});
