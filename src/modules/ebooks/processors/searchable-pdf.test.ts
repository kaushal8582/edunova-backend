import { describe, expect, it } from 'vitest';
import sharp from 'sharp';
import {
  assertPdfHasExtractableText,
  generateSearchablePdf,
} from './searchable-pdf.generator';

describe('searchable PDF generator', () => {
  it('embeds an invisible selectable text layer over the original image', async () => {
    const imageBuffer = await sharp({
      create: { width: 400, height: 560, channels: 3, background: '#f5f0e6' },
    })
      .png()
      .toBuffer();

    const pdf = await generateSearchablePdf([
      {
        pageNumber: 1,
        imageBuffer,
        imageMimeType: 'image/png',
        pageWidth: 400,
        pageHeight: 560,
        words: [
          {
            text: 'Photosynthesis',
            bbox: { x: 40, y: 80, width: 180, height: 28 },
            baselineY: 108,
          },
          { text: 'is', bbox: { x: 230, y: 80, width: 24, height: 28 }, baselineY: 108 },
          {
            text: 'process',
            bbox: { x: 40, y: 120, width: 110, height: 28 },
            baselineY: 148,
          },
        ],
      },
    ]);

    const check = await assertPdfHasExtractableText(pdf, { minChars: 10 });
    expect(check.ok).toBe(true);
    expect(check.pageCount).toBe(1);
    expect(check.sample.toLowerCase()).toContain('photosynthesis');
  });
});
