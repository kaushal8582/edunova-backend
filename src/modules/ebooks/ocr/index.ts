import { getEnv } from '../../../config/env';
import { NoneOcrProvider } from './none.ocr';
import { StubOcrProvider } from './stub.ocr';
import { TesseractOcrProvider } from './tesseract.ocr';
import type { OcrProvider } from './ocr.types';

export type { OcrProvider, OcrPageResult, OcrWordBox } from './ocr.types';

let cached: OcrProvider | null = null;

export function getOcrProvider(): OcrProvider {
  if (cached) return cached;
  const provider = getEnv().OCR_PROVIDER;
  if (provider === 'tesseract') cached = new TesseractOcrProvider();
  else if (provider === 'stub') cached = new StubOcrProvider();
  else cached = new NoneOcrProvider();
  return cached;
}

/** Test helper */
export function setOcrProvider(provider: OcrProvider | null): void {
  cached = provider;
}
