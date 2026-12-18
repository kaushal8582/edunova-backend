import { PDFDocument } from 'pdf-lib';
import { getEnv } from '../../../config/env';
import { isPdfBuffer } from './file-signature';

export interface PdfNativePageText {
  pageNumber: number;
  text: string;
  hasUsableText: boolean;
  width: number;
  height: number;
}

export interface ProcessedPdfPage {
  sourcePageNumber: number;
  width: number;
  height: number;
  /** Single-page PDF bytes preserving original appearance */
  pagePdfBuffer: Buffer;
  extractedText: string;
  usedOcr: boolean;
  hasUsableNativeText: boolean;
  ocrUnavailableReason?: string;
}

function hasUsableEmbeddedText(text: string): boolean {
  const compact = text.replace(/\s+/g, '');
  if (compact.length < 25) return false;
  const letters = (text.match(/[A-Za-z0-9]/g) || []).length;
  return letters / Math.max(1, compact.length) > 0.35;
}

/**
 * Extract native text per page using pdf-parse.
 * Page appearance is preserved later by copying pages with pdf-lib (no rasterization).
 * Full OCR for scanned PDF pages requires a page-render pipeline (future); those pages
 * are marked NEEDS_REVIEW when OCR cannot run on a raster.
 */
export async function extractPdfNativeText(buffer: Buffer): Promise<{
  pageCount: number;
  pages: PdfNativePageText[];
}> {
  if (!isPdfBuffer(buffer)) {
    throw new Error('Invalid PDF signature');
  }
  if (buffer.includes(Buffer.from('/Encrypt'))) {
    throw new Error('Password-protected or encrypted PDFs are not supported');
  }

  const { PDFParse } = await import('pdf-parse');
  const parser = new PDFParse({ data: buffer });
  try {
    const info = await parser.getInfo({ parsePageInfo: true });
    const textResult = await parser.getText();
    const pageCount = info.total || textResult.total || 0;
    const env = getEnv();
    if (pageCount <= 0) throw new Error('PDF has no pages');
    if (pageCount > env.MAX_CHAPTER_PDF_PAGES) {
      throw new Error(
        `PDF exceeds maximum allowed pages (${env.MAX_CHAPTER_PDF_PAGES})`
      );
    }

    const pages: PdfNativePageText[] = [];
    const textPages = textResult.pages || [];
    for (let i = 0; i < pageCount; i += 1) {
      const pageText = textPages[i]?.text || '';
      const pageInfo = (
        info as { pages?: Array<{ width?: number; height?: number }> }
      ).pages?.[i];
      pages.push({
        pageNumber: i + 1,
        text: pageText,
        hasUsableText: hasUsableEmbeddedText(pageText),
        width: pageInfo?.width || 612,
        height: pageInfo?.height || 792,
      });
    }
    return { pageCount, pages };
  } finally {
    if (typeof parser.destroy === 'function') {
      await parser.destroy();
    }
  }
}

export async function processChapterPdfBuffer(
  buffer: Buffer
): Promise<ProcessedPdfPage[]> {
  const native = await extractPdfNativeText(buffer);
  const sourceDoc = await PDFDocument.load(buffer, { ignoreEncryption: false });
  const results: ProcessedPdfPage[] = [];

  for (const page of native.pages) {
    const single = await PDFDocument.create();
    const [copied] = await single.copyPages(sourceDoc, [page.pageNumber - 1]);
    single.addPage(copied);
    const pagePdfBuffer = Buffer.from(await single.save());

    if (page.hasUsableText) {
      results.push({
        sourcePageNumber: page.pageNumber,
        width: page.width,
        height: page.height,
        pagePdfBuffer,
        extractedText: page.text.trim(),
        usedOcr: false,
        hasUsableNativeText: true,
      });
    } else {
      results.push({
        sourcePageNumber: page.pageNumber,
        width: page.width,
        height: page.height,
        pagePdfBuffer,
        extractedText: '',
        usedOcr: false,
        hasUsableNativeText: false,
        ocrUnavailableReason:
          'Scanned PDF page raster OCR requires page rendering; appearance preserved, text layer pending review',
      });
    }
  }

  return results;
}

export async function mergePdfPageBuffers(pagePdfs: Buffer[]): Promise<Buffer> {
  const out = await PDFDocument.create();
  for (const bytes of pagePdfs) {
    const doc = await PDFDocument.load(bytes);
    const pages = await out.copyPages(doc, doc.getPageIndices());
    for (const p of pages) out.addPage(p);
  }
  return Buffer.from(await out.save());
}
