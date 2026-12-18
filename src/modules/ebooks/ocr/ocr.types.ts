export interface OcrWordBox {
  text: string;
  confidence: number;
  /** Top-left origin, pixel space of the OCR image. */
  bbox: { x: number; y: number; width: number; height: number };
  /** Optional baseline Y from top of image (more accurate PDF placement). */
  baselineY?: number;
}

export interface OcrBlock {
  text: string;
  type: 'word' | 'line' | 'paragraph' | 'block';
  confidence: number;
  boundingBox: { x: number; y: number; width: number; height: number };
}

export interface OcrPageResult {
  pageWidth: number;
  pageHeight: number;
  text: string;
  confidence: number;
  words: OcrWordBox[];
  blocks: OcrBlock[];
  provider: string;
}

export interface OcrProvider {
  readonly name: string;
  isAvailable(): boolean;
  recognizeImage(params: {
    imageBuffer: Buffer;
    mimeType?: string;
    pageWidth?: number;
    pageHeight?: number;
  }): Promise<OcrPageResult>;
}
