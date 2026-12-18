import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Book } from '../models/book.model';
import { BookVersion } from '../models/book-version.model';
import { BookFormat, BookStatus, BookVersionProcessingStatus } from '../../shared/constants';
import { EbookProcessingStage } from '../../../constants/ebook.constants';
import { getObjectStorage } from '../../../infrastructure/storage';
import type { ProcessBookVersionJobData } from '../../../infrastructure/queues/bullmq';
import { extractPdfChapters } from '../processors/pdf.processor';
import { extractEpubChapters } from '../processors/epub.processor';

async function withTempFile(
  prefix: string,
  data: Buffer,
  fn: (filePath: string) => Promise<void>
): Promise<void> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), prefix));
  const filePath = path.join(dir, 'asset.bin');
  try {
    await fs.writeFile(filePath, data);
    await fn(filePath);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

/**
 * Book-version processor — metadata only.
 * Does NOT auto-detect / create chapters. Admins add chapters manually and upload
 * chapter-wise content (OCR / searchable PDF) from Admin.
 */
export async function processBookVersionJob(
  data: ProcessBookVersionJobData
): Promise<void> {
  const version = await BookVersion.findById(data.versionId);
  if (!version) {
    throw new Error(`BookVersion ${data.versionId} not found`);
  }
  if (version.bookId.toString() !== data.bookId) {
    throw new Error('bookId/versionId mismatch');
  }
  if (!version.formats.length) {
    throw new Error('No formats to process');
  }

  const storage = getObjectStorage();
  const startedAt = new Date();

  version.processingStatus = BookVersionProcessingStatus.PROCESSING;
  version.processingErrors = [];
  version.processingProgress = {
    currentStage: EbookProcessingStage.DOWNLOADING,
    progressPercentage: 15,
    startedAt,
    extractedChapters: 0,
  };
  await version.save();

  await Book.updateOne(
    { _id: data.bookId },
    { $set: { status: BookStatus.PROCESSING } }
  );

  try {
    let totalWords = 0;
    let hasToc = false;
    let pageCount: number | undefined;
    let ocrStatus: 'NOT_REQUIRED' | 'UNAVAILABLE' | 'REQUIRED' | 'COMPLETED' | 'FAILED' =
      'NOT_REQUIRED';

    for (const formatEntry of version.formats) {
      version.processingProgress = {
        ...version.processingProgress,
        currentStage: EbookProcessingStage.EXTRACTING_METADATA,
        progressPercentage: 40,
      };
      await version.save();

      const buffer = await storage.getObjectBuffer(formatEntry.storageKey);

      await withTempFile('edunova-ebook-', buffer, async () => {
        // temp path available for future streaming parsers
      });

      if (formatEntry.format === BookFormat.PDF) {
        const pdf = await extractPdfChapters(buffer);
        pageCount = pdf.pageCount;
        formatEntry.pageCount = pdf.pageCount;
        formatEntry.processingMetadata = {
          extractor: 'pdf-parse',
          extractorVersion: '1',
          extra: {
            ...pdf.metadata,
            autoChapterExtraction: false,
            outlineChapterCandidates: pdf.chapters.length,
          },
        };
        ocrStatus = pdf.ocrStatus;
        totalWords += pdf.wordCount;

        if (pdf.ocrRequired && pdf.ocrStatus === 'UNAVAILABLE') {
          version.processingErrors.push({
            code: 'OCR_UNAVAILABLE',
            message:
              'PDF appears scanned/image-based. Chapters are manual — upload chapter content and regenerate OCR per chapter in Admin.',
            format: BookFormat.PDF,
            occurredAt: new Date(),
          });
          version.processingProgress = {
            ...version.processingProgress,
            currentStage: EbookProcessingStage.OCR_REQUIRED,
            ocrStatus: 'UNAVAILABLE',
          };
        }
        // Intentionally skip auto chapter creation (outline / heading detect).
      }

      if (formatEntry.format === BookFormat.EPUB) {
        const epub = await extractEpubChapters(buffer);
        hasToc = hasToc || epub.hasToc;
        totalWords += epub.wordCount;
        formatEntry.processingMetadata = {
          extractor: 'epub-jszip',
          extractorVersion: '1',
          extra: {
            ...epub.metadata,
            autoChapterExtraction: false,
            navChapterCandidates: epub.chapters.length,
          },
        };
        // Intentionally skip auto chapter creation from EPUB nav.
      }
    }

    version.markModified('formats');
    version.processingStatus = BookVersionProcessingStatus.COMPLETED;
    version.extractionMetadata = {
      chapterCount: 0,
      wordCount: totalWords,
      hasToc,
      extra: {
        processor: 'book-processor-v2-manual-chapters',
        autoChapterExtraction: false,
      },
    };
    version.processingProgress = {
      currentStage: EbookProcessingStage.REVIEW_REQUIRED,
      progressPercentage: 100,
      processedPages: pageCount,
      totalPages: pageCount,
      extractedChapters: 0,
      startedAt,
      completedAt: new Date(),
      ocrStatus,
    };
    await version.save();

    await Book.updateOne(
      { _id: data.bookId, status: BookStatus.PROCESSING },
      { $set: { status: BookStatus.REVIEW } }
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Processing failed';
    version.processingStatus = BookVersionProcessingStatus.FAILED;
    version.processingErrors.push({
      code: 'PROCESSING_FAILED',
      message,
      occurredAt: new Date(),
    });
    version.processingProgress = {
      ...version.processingProgress,
      currentStage: EbookProcessingStage.FAILED,
      progressPercentage: version.processingProgress?.progressPercentage ?? 0,
      errorMessage: message,
      completedAt: new Date(),
    };
    await version.save();

    await Book.updateOne(
      { _id: data.bookId },
      { $set: { status: BookStatus.FAILED } }
    );
    throw error;
  }
}
