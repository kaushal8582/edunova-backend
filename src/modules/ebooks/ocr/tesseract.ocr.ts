import type { OcrBlock, OcrProvider, OcrPageResult, OcrWordBox } from './ocr.types';

type TessBBox = { x0: number; y0: number; x1: number; y1: number };

type TessWord = {
  text?: string;
  confidence?: number;
  bbox: TessBBox;
};

type TessLine = {
  text?: string;
  confidence?: number;
  bbox: TessBBox;
  baseline?: { x0: number; y0: number; x1: number; y1: number };
  rowAttributes?: { rowHeight?: number; descenders?: number; ascenders?: number };
  words?: TessWord[];
};

type TessParagraph = {
  text?: string;
  confidence?: number;
  bbox: TessBBox;
  lines?: TessLine[];
};

type TessBlock = {
  text?: string;
  confidence?: number;
  bbox: TessBBox;
  paragraphs?: TessParagraph[];
};

type TessPageData = {
  text?: string;
  confidence?: number;
  blocks?: TessBlock[];
  hocr?: string;
};

function bboxFrom(b: TessBBox) {
  return {
    x: b.x0,
    y: b.y0,
    width: Math.max(1, b.x1 - b.x0),
    height: Math.max(1, b.y1 - b.y0),
  };
}

/**
 * tesseract.js v7+ only returns structured blocks when output options request them.
 * Without `{ blocks: true }`, word bboxes are missing and text falls back to unaligned lines.
 */
async function createTessWorker() {
  const { createWorker } = await import('tesseract.js');
  try {
    return await createWorker(['eng', 'hin']);
  } catch {
    return createWorker('eng');
  }
}

function collectFromBlocks(blocks: TessBlock[]): {
  words: OcrWordBox[];
  blockMeta: OcrBlock[];
} {
  const words: OcrWordBox[] = [];
  const blockMeta: OcrBlock[] = [];

  for (const block of blocks) {
    if (block.text?.trim()) {
      blockMeta.push({
        text: block.text.trim(),
        type: 'block',
        confidence: typeof block.confidence === 'number' ? block.confidence : 0,
        boundingBox: bboxFrom(block.bbox),
      });
    }
    for (const para of block.paragraphs ?? []) {
      if (para.text?.trim()) {
        blockMeta.push({
          text: para.text.trim(),
          type: 'paragraph',
          confidence: typeof para.confidence === 'number' ? para.confidence : 0,
          boundingBox: bboxFrom(para.bbox),
        });
      }
      for (const line of para.lines ?? []) {
        if (line.text?.trim()) {
          blockMeta.push({
            text: line.text.trim(),
            type: 'line',
            confidence: typeof line.confidence === 'number' ? line.confidence : 0,
            boundingBox: bboxFrom(line.bbox),
          });
        }
        const baselineY = line.baseline?.y0;
        for (const word of line.words ?? []) {
          if (!word.text?.trim()) continue;
          const conf = typeof word.confidence === 'number' ? word.confidence : 0;
          // Keep low-confidence tokens so searchable PDFs select more of the page.
          if (conf > 0 && conf < 8) continue;
          const cleaned = String(word.text).trim().replace(/\s+/g, ' ');
          if (!cleaned) continue;
          words.push({
            text: cleaned,
            confidence: conf,
            bbox: bboxFrom(word.bbox),
            baselineY,
          });
          blockMeta.push({
            text: cleaned,
            type: 'word',
            confidence: conf,
            boundingBox: bboxFrom(word.bbox),
          });
        }
      }
    }
  }

  return { words, blockMeta };
}

/** Fallback parser if blocks array is empty but hOCR is present. */
function collectFromHocr(hocr: string): OcrWordBox[] {
  const words: OcrWordBox[] = [];
  const re =
    /class=['"]ocrx_word['"][^>]*title=['"]([^'"]*)['"][^>]*>([^<]*)</gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(hocr))) {
    const title = match[1] || '';
    const text = (match[2] || '').trim();
    if (!text) continue;
    const bboxMatch = /bbox\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)/i.exec(title);
    const confMatch = /x_wconf\s+(-?\d+)/i.exec(title);
    if (!bboxMatch) continue;
    const x0 = Number(bboxMatch[1]);
    const y0 = Number(bboxMatch[2]);
    const x1 = Number(bboxMatch[3]);
    const y1 = Number(bboxMatch[4]);
    const confidence = confMatch ? Number(confMatch[1]) : 0;
    if (confidence > 0 && confidence < 8) continue;
    words.push({
      text: text.replace(/\s+/g, ' '),
      confidence,
      bbox: { x: x0, y: y0, width: Math.max(1, x1 - x0), height: Math.max(1, y1 - y0) },
    });
  }
  return words;
}

export class TesseractOcrProvider implements OcrProvider {
  readonly name = 'tesseract';

  isAvailable(): boolean {
    return true;
  }

  async recognizeImage(params: {
    imageBuffer: Buffer;
    mimeType?: string;
    pageWidth?: number;
    pageHeight?: number;
  }): Promise<OcrPageResult> {
    const worker = await createTessWorker();
    try {
      // PSM 3 = fully automatic page segmentation (better line/word boxes for textbooks).
      await worker.setParameters({
        tessedit_pageseg_mode: '3',
        preserve_interword_spaces: '1',
        user_defined_dpi: '300',
      } as Record<string, string>);

      const result = await worker.recognize(
        params.imageBuffer,
        {},
        { text: true, blocks: true, hocr: true }
      );
      const data = result.data as unknown as TessPageData;

      let words: OcrWordBox[] = [];
      let blocks: OcrBlock[] = [];

      if (Array.isArray(data.blocks) && data.blocks.length) {
        const collected = collectFromBlocks(data.blocks);
        words = collected.words;
        blocks = collected.blockMeta;
      }

      if (!words.length && data.hocr) {
        words = collectFromHocr(data.hocr);
        blocks = words.map((w) => ({
          text: w.text,
          type: 'word' as const,
          confidence: w.confidence,
          boundingBox: { ...w.bbox },
        }));
      }

      const avgConfidence =
        words.length > 0
          ? words.reduce((sum, w) => sum + w.confidence, 0) / words.length
          : typeof data.confidence === 'number'
            ? data.confidence
            : 0;

      return {
        pageWidth: params.pageWidth || 1,
        pageHeight: params.pageHeight || 1,
        text: (data.text || '').trim(),
        confidence: avgConfidence,
        words,
        blocks,
        provider: this.name,
      };
    } finally {
      await worker.terminate();
    }
  }
}
