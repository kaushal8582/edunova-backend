import sharp from 'sharp';
import { getEnv } from '../../../config/env';
import { getOcrProvider } from '../ocr';
import type { OcrPageResult } from '../ocr';
import { detectImageMime } from './file-signature';
import {
  assertPdfHasExtractableText,
  generateSearchablePdf,
} from './searchable-pdf.generator';

export interface ProcessedImagePage {
  width: number;
  height: number;
  imageBuffer: Buffer;
  imageMimeType: 'image/png' | 'image/jpeg';
  extractedText: string;
  ocr?: OcrPageResult;
  usedOcr: boolean;
  ocrUnavailable: boolean;
  pagePdfBuffer: Buffer;
  searchableValidated: boolean;
}

/**
 * Normalize image orientation, OCR when available, and build a one-page searchable PDF.
 * Original raster is kept as the only visible page content; OCR becomes an invisible text layer.
 */
export async function processChapterImageBuffer(
  buffer: Buffer
): Promise<ProcessedImagePage> {
  const detected = detectImageMime(buffer);
  if (!detected) {
    throw new Error('Unsupported or corrupt image file');
  }

  const normalized = await sharp(buffer).rotate().png().toBuffer({ resolveWithObject: true });
  const imageBuffer = normalized.data;
  const width = normalized.info.width;
  const height = normalized.info.height;

  if (width < 16 || height < 16) {
    throw new Error('Image dimensions are too small for OCR');
  }

  const ocrProvider = getOcrProvider();
  let ocr: OcrPageResult | undefined;
  let usedOcr = false;
  let ocrUnavailable = false;
  let extractedText = '';

  if (ocrProvider.isAvailable()) {
    ocr = await ocrProvider.recognizeImage({
      imageBuffer,
      mimeType: 'image/png',
      pageWidth: width,
      pageHeight: height,
    });
    // Force coordinate space to match the raster we embed.
    ocr = {
      ...ocr,
      pageWidth: width,
      pageHeight: height,
    };
    extractedText = ocr.text;
    usedOcr = true;
  } else {
    ocrUnavailable = true;
  }

  const pagePdfBuffer = await generateSearchablePdf([
    {
      pageNumber: 1,
      imageBuffer,
      imageMimeType: 'image/png',
      pageWidth: width,
      pageHeight: height,
      text: extractedText,
      words: ocr?.words,
    },
  ]);

  let searchableValidated = false;
  if (usedOcr && extractedText.trim()) {
    const check = await assertPdfHasExtractableText(pagePdfBuffer, { minChars: 1 });
    searchableValidated = check.ok;
    if (!check.ok) {
      throw new Error(
        'Searchable PDF validation failed: generated page has no extractable text layer'
      );
    }
  }

  const env = getEnv();
  if (imageBuffer.length > env.MAX_CHAPTER_IMAGE_BYTES * 2) {
    throw new Error('Normalized image exceeds processing size limits');
  }

  return {
    width,
    height,
    imageBuffer,
    imageMimeType: 'image/png',
    extractedText,
    ocr,
    usedOcr,
    ocrUnavailable,
    pagePdfBuffer,
    searchableValidated,
  };
}
