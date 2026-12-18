import fs from 'node:fs';
import path from 'node:path';
import fontkit from '@pdf-lib/fontkit';
import {
  PDFDocument,
  StandardFonts,
  TextRenderingMode,
  beginText,
  endText,
  popGraphicsState,
  pushGraphicsState,
  setFontAndSize,
  setTextMatrix,
  setTextRenderingMode,
  showText,
  type PDFFont,
  type PDFPage,
} from 'pdf-lib';
import { PDFParse } from 'pdf-parse';

export interface SearchablePageInput {
  pageNumber: number;
  imageBuffer: Buffer;
  imageMimeType: 'image/png' | 'image/jpeg';
  pageWidth: number;
  pageHeight: number;
  text?: string;
  words?: Array<{
    text: string;
    bbox: { x: number; y: number; width: number; height: number };
    confidence?: number;
    /** Baseline Y from top of image (preferred). */
    baselineY?: number;
  }>;
}

const DEVANAGARI_RE = /[\u0900-\u097F]/;
const LATIN_SAFE_RE = /^[\x20-\x7E\u00A0-\u00FF\s]+$/;

function fontsDir(): string {
  return path.resolve(__dirname, '../../../../assets/fonts');
}

function loadFontBytes(fileName: string): Buffer | null {
  try {
    const full = path.join(fontsDir(), fileName);
    if (!fs.existsSync(full)) return null;
    return fs.readFileSync(full);
  } catch {
    return null;
  }
}

function sanitizeForFont(raw: string, allowDevanagari: boolean): string {
  let out = raw.normalize('NFKC').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
  if (allowDevanagari) {
    out = out.replace(/[^\x20-\x7E\u00A0-\u00FF\u0900-\u097F]/g, ' ');
  } else {
    out = out.replace(/[^\x20-\x7E\u00A0-\u00FF]/g, ' ');
  }
  return out.replace(/\s+/g, ' ').trim();
}

function drawInvisibleWord(params: {
  page: PDFPage;
  font: PDFFont;
  text: string;
  x: number;
  y: number;
  fontSize: number;
  boxWidth: number;
}): void {
  if (!params.text) return;

  let fontSize = Math.min(96, Math.max(4, params.fontSize));
  let textWidth = 0;
  try {
    textWidth = params.font.widthOfTextAtSize(params.text, fontSize);
  } catch {
    return;
  }
  if (textWidth <= 0) return;

  let scaleX = params.boxWidth > 0 ? params.boxWidth / textWidth : 1;
  if (!Number.isFinite(scaleX) || scaleX <= 0) scaleX = 1;
  // Keep scale reasonable so hit-testing stays close to the visible glyphs.
  scaleX = Math.min(3.5, Math.max(0.35, scaleX));

  try {
    const glyphs = params.font.encodeText(params.text);
    params.page.pushOperators(
      pushGraphicsState(),
      beginText(),
      setTextRenderingMode(TextRenderingMode.Invisible),
      setFontAndSize(params.font.name, fontSize),
      setTextMatrix(scaleX, 0, 0, 1, params.x, params.y),
      showText(glyphs),
      endText(),
      popGraphicsState()
    );
  } catch {
    // Skip words that cannot be encoded with the chosen font.
  }
}

/**
 * Build a multi-page PDF with original image background + invisible OCR text layer.
 * Word boxes use image pixel space (top-left origin).
 */
export async function generateSearchablePdf(
  pages: SearchablePageInput[]
): Promise<Buffer> {
  const sorted = [...pages].sort((a, b) => a.pageNumber - b.pageNumber);
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);

  const helvetica = await doc.embedFont(StandardFonts.Helvetica);

  // Helvetica stays extractable in common PDF readers for Latin.
  // Noto Devanagari is used only when Hindi glyphs are present.
  const devaBytes = loadFontBytes('NotoSansDevanagari-Regular.ttf');
  const latinExtraBytes = loadFontBytes('NotoSans-Regular.ttf');
  const devaFont = devaBytes
    ? await doc.embedFont(devaBytes, { subset: false })
    : helvetica;
  const latinExtraFont = latinExtraBytes
    ? await doc.embedFont(latinExtraBytes, { subset: false })
    : helvetica;

  for (const page of sorted) {
    const width = Math.max(72, page.pageWidth);
    const height = Math.max(72, page.pageHeight);
    const pdfPage = doc.addPage([width, height]);

    const image =
      page.imageMimeType === 'image/png'
        ? await doc.embedPng(page.imageBuffer)
        : await doc.embedJpg(page.imageBuffer);

    pdfPage.drawImage(image, {
      x: 0,
      y: 0,
      width,
      height,
    });

    const scaleX = width / Math.max(1, page.pageWidth);
    const scaleY = height / Math.max(1, page.pageHeight);

    const words = (page.words ?? []).filter((w) => w.text?.trim());
    if (words.length) {
      for (const word of words) {
        const hasDevanagari = DEVANAGARI_RE.test(word.text);
        const latinSafe = LATIN_SAFE_RE.test(word.text);
        const font = hasDevanagari
          ? devaFont
          : latinSafe
            ? helvetica
            : latinExtraFont;
        const text = sanitizeForFont(word.text, hasDevanagari);
        if (!text) continue;

        const boxH = Math.max(5, word.bbox.height * scaleY);
        const boxW = Math.max(3, word.bbox.width * scaleX);
        // Match OCR box height closely; slightly underfill to avoid overlap with neighbors.
        const fontSize = Math.min(80, Math.max(5, boxH * 0.85));
        const x = word.bbox.x * scaleX;

        // Prefer Tesseract baseline when present; else bottom of word bbox.
        const topBasedBaseline =
          typeof word.baselineY === 'number' ? word.baselineY : word.bbox.y + word.bbox.height;
        // Nudge slightly up so descenders stay inside the glyph box.
        const y = height - topBasedBaseline * scaleY + boxH * 0.08;

        drawInvisibleWord({
          page: pdfPage,
          font,
          text,
          x: Math.max(0, x),
          y: Math.max(0, Math.min(height - 1, y)),
          fontSize,
          boxWidth: boxW,
        });
      }
    } else if (page.text?.trim()) {
      // Last-resort fallback only — not position-accurate.
      const lines = page.text.split(/\n+/).map((l) => l.trim()).filter(Boolean);
      const lineHeight = Math.max(12, height / Math.max(lines.length + 2, 30));
      let cursorY = height - lineHeight;
      for (const line of lines.slice(0, 200)) {
        const hasDevanagari = DEVANAGARI_RE.test(line);
        const font = hasDevanagari ? devaFont : helvetica;
        const text = sanitizeForFont(line.slice(0, 240), hasDevanagari);
        if (!text) {
          cursorY -= lineHeight;
          continue;
        }
        drawInvisibleWord({
          page: pdfPage,
          font,
          text,
          x: 24,
          y: Math.max(8, cursorY),
          fontSize: Math.min(16, lineHeight * 0.75),
          boxWidth: Math.max(40, width - 48),
        });
        cursorY -= lineHeight;
        if (cursorY < 8) break;
      }
    }
  }

  return Buffer.from(await doc.save());
}

export async function assertPdfHasExtractableText(
  pdfBuffer: Buffer,
  options?: { minChars?: number }
): Promise<{ ok: boolean; extractedLength: number; pageCount: number; sample: string }> {
  const minChars = options?.minChars ?? 1;
  const parser = new PDFParse({ data: pdfBuffer });
  try {
    const textResult = await parser.getText();
    const text = (textResult.text || '').replace(/\s+/g, ' ').trim();
    const pageCount = textResult.total || 0;
    return {
      ok: text.length >= minChars,
      extractedLength: text.length,
      pageCount,
      sample: text.slice(0, 120),
    };
  } finally {
    if (typeof parser.destroy === 'function') {
      await parser.destroy();
    }
  }
}
