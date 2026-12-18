/**
 * Reuse ebook PDF native-text extraction for import pages.
 */
export {
  extractPdfNativeText,
  type PdfNativePageText,
} from '../../ebooks/processors/chapter-pdf.processor';

export function hasUsableImportText(text: string): boolean {
  const compact = text.replace(/\s+/g, '');
  if (compact.length < 40) return false;
  const letters = (text.match(/[A-Za-z0-9]/g) || []).length;
  return letters / Math.max(1, compact.length) > 0.3;
}
