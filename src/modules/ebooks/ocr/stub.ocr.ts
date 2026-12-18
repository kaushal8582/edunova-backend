import type { OcrProvider, OcrPageResult } from './ocr.types';

/** Deterministic stub for tests — does not claim real OCR accuracy. */
export class StubOcrProvider implements OcrProvider {
  readonly name = 'stub';

  isAvailable(): boolean {
    return true;
  }

  async recognizeImage(params: {
    imageBuffer: Buffer;
    mimeType?: string;
    pageWidth?: number;
    pageHeight?: number;
  }): Promise<OcrPageResult> {
    const pageWidth = params.pageWidth || 200;
    const pageHeight = params.pageHeight || 280;
    const text = 'Stub selectable OCR text';
    const words = text.split(/\s+/).map((word, index) => ({
      text: word,
      confidence: 90,
      bbox: {
        x: 20 + index * 50,
        y: 40,
        width: 46,
        height: 18,
      },
      baselineY: 58,
    }));

    return {
      pageWidth,
      pageHeight,
      text,
      confidence: 90,
      words,
      blocks: words.map((w) => ({
        text: w.text,
        type: 'word' as const,
        confidence: w.confidence,
        boundingBox: { ...w.bbox },
      })),
      provider: this.name,
    };
  }
}
