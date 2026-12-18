import type { OcrProvider, OcrPageResult } from './ocr.types';

export class NoneOcrProvider implements OcrProvider {
  readonly name = 'none';

  isAvailable(): boolean {
    return false;
  }

  async recognizeImage(): Promise<OcrPageResult> {
    throw new Error('OCR provider is not configured (OCR_PROVIDER=none)');
  }
}
