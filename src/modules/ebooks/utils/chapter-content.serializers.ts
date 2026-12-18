import type { IChapterContent } from '../models/chapter-content.model';
import type { IChapterPage } from '../models/chapter-page.model';

type WithId<T> = T & { _id: { toString(): string } };

export function serializeChapterContent(doc: WithId<IChapterContent>) {
  return {
    id: doc._id.toString(),
    bookId: doc.bookId.toString(),
    bookVersionId: doc.bookVersionId.toString(),
    chapterId: doc.chapterId.toString(),
    uploadedBy: doc.uploadedBy?.toString() ?? null,
    sourceFiles: (doc.sourceFiles ?? []).map((s) => ({
      sourceFileId: s.sourceFileId,
      type: s.type,
      originalFileName: s.originalFileName,
      mimeType: s.mimeType,
      sizeBytes: s.sizeBytes,
      uploadOrder: s.uploadOrder,
      pageCount: s.pageCount ?? null,
      width: s.width ?? null,
      height: s.height ?? null,
      processingStatus: s.processingStatus,
      processingError: s.processingError ?? null,
      uploadedAt: s.uploadedAt,
      // storageKey intentionally omitted from default admin list for safety; preview uses signed URLs
    })),
    processingStatus: doc.processingStatus,
    processingProgress: doc.processingProgress ?? null,
    totalPages: doc.totalPages,
    completedPages: doc.completedPages,
    failedPages: doc.failedPages,
    finalPdfFileName: doc.finalPdfFileName ?? null,
    searchablePdf: doc.searchablePdf,
    hasFinalPdf: Boolean(doc.finalPdfStorageKey),
    lastProcessedAt: doc.lastProcessedAt ?? null,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

export function serializeChapterPage(doc: WithId<IChapterPage>) {
  return {
    id: doc._id.toString(),
    bookId: doc.bookId.toString(),
    bookVersionId: doc.bookVersionId.toString(),
    chapterId: doc.chapterId.toString(),
    chapterContentId: doc.chapterContentId.toString(),
    pageNumber: doc.pageNumber,
    sourceFileId: doc.sourceFileId,
    sourcePageNumber: doc.sourcePageNumber,
    sourceType: doc.sourceType,
    pageWidth: doc.pageWidth ?? null,
    pageHeight: doc.pageHeight ?? null,
    extractedText: doc.extractedText ?? null,
    ocrStatus: doc.ocrStatus,
    ocrConfidence: doc.ocrConfidence ?? null,
    hasOcrData: Boolean(doc.ocrStorageKey),
    processingStatus: doc.processingStatus,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}
