import { getEnv } from '../../../config/env';
import {
  ChapterContentProcessingStatus,
  ChapterPageOcrStatus,
  ChapterPageProcessingStatus,
  ChapterSourceFileProcessingStatus,
  ChapterSourceFileType,
} from '../../../constants/ebook.constants';
import {
  buildChapterFinalPdfKey,
  buildChapterOcrJsonKey,
  buildChapterPageImageKey,
  getObjectStorage,
} from '../../../infrastructure/storage';
import { ChapterContent } from '../models/chapter-content.model';
import { ChapterPage } from '../models/chapter-page.model';
import sharp from 'sharp';
import { getOcrProvider } from '../ocr';
import { processChapterImageBuffer } from '../processors/chapter-image.processor';
import {
  mergePdfPageBuffers,
  processChapterPdfBuffer,
} from '../processors/chapter-pdf.processor';
import { generateSearchablePdf } from '../processors/searchable-pdf.generator';

export interface ChapterContentJobData {
  bookId: string;
  bookVersionId: string;
  chapterId: string;
  chapterContentId: string;
  sourceFileId?: string;
  regenerateOnly?: boolean;
  requestedBy?: string;
}

async function setProgress(
  contentId: string,
  patch: {
    processingStatus?: ChapterContentProcessingStatus;
    currentStage?: string;
    progressPercentage?: number;
    totalPages?: number;
    completedPages?: number;
    failedPages?: number;
    errorMessage?: string;
  }
) {
  const content = await ChapterContent.findById(contentId);
  if (!content) return;
  if (patch.processingStatus) content.processingStatus = patch.processingStatus;
  content.processingProgress = {
    ...(content.processingProgress ?? {}),
    currentStage: patch.currentStage ?? content.processingProgress?.currentStage,
    progressPercentage:
      patch.progressPercentage ?? content.processingProgress?.progressPercentage ?? 0,
    totalPages: patch.totalPages ?? content.totalPages,
    completedPages: patch.completedPages ?? content.completedPages,
    failedPages: patch.failedPages ?? content.failedPages,
    errorMessage: patch.errorMessage,
    startedAt: content.processingProgress?.startedAt ?? new Date(),
  };
  if (patch.totalPages != null) content.totalPages = patch.totalPages;
  if (patch.completedPages != null) content.completedPages = patch.completedPages;
  if (patch.failedPages != null) content.failedPages = patch.failedPages;
  await content.save();
}

/**
 * Process one source file (PDF or IMAGE) into ChapterPage rows, then regenerate final PDF.
 */
export async function processChapterSourceJob(data: ChapterContentJobData): Promise<void> {
  const content = await ChapterContent.findById(data.chapterContentId);
  if (!content) throw new Error('ChapterContent not found');
  if (content.chapterId.toString() !== data.chapterId) {
    throw new Error('chapterId mismatch');
  }

  const storage = getObjectStorage();
  const env = getEnv();
  const lowConfidence = env.OCR_LOW_CONFIDENCE_THRESHOLD;

  await setProgress(content._id.toString(), {
    processingStatus: ChapterContentProcessingStatus.PROCESSING,
    currentStage: 'DOWNLOADING',
    progressPercentage: 10,
  });

  const sources = data.sourceFileId
    ? content.sourceFiles.filter((s) => s.sourceFileId === data.sourceFileId)
    : [...content.sourceFiles].sort((a, b) => a.uploadOrder - b.uploadOrder);

  if (!sources.length && !data.regenerateOnly) {
    throw new Error('No source files to process');
  }

  let failed = 0;

  for (const source of sources) {
    source.processingStatus = ChapterSourceFileProcessingStatus.PROCESSING;
    content.markModified('sourceFiles');
    await content.save();

    try {
      const buffer = await storage.getObjectBuffer(source.storageKey);

      if (source.type === ChapterSourceFileType.PDF) {
        await setProgress(content._id.toString(), {
          processingStatus: ChapterContentProcessingStatus.PROCESSING,
          currentStage: 'EXTRACTING_PDF',
          progressPercentage: 25,
        });
        const pages = await processChapterPdfBuffer(buffer);
        source.pageCount = pages.length;

        for (const page of pages) {
          const imageKey = buildChapterPageImageKey({
            bookId: data.bookId,
            versionId: data.bookVersionId,
            chapterId: data.chapterId,
            sourceFileId: source.sourceFileId,
            sourcePageNumber: page.sourcePageNumber,
          });
          // Store single-page PDF bytes as "image" alternative for PDF sources.
          await storage.putObject({
            key: imageKey,
            body: page.pagePdfBuffer,
            contentType: 'application/pdf',
          });

          let ocrStorageKey: string | undefined;
          if (page.extractedText) {
            ocrStorageKey = buildChapterOcrJsonKey({
              bookId: data.bookId,
              versionId: data.bookVersionId,
              chapterId: data.chapterId,
              sourceFileId: source.sourceFileId,
              sourcePageNumber: page.sourcePageNumber,
            });
            await storage.putObject({
              key: ocrStorageKey,
              body: Buffer.from(
                JSON.stringify({
                  pageNumber: page.sourcePageNumber,
                  pageWidth: page.width,
                  pageHeight: page.height,
                  text: page.extractedText,
                  words: [],
                  provider: page.usedOcr ? 'ocr' : 'native-pdf',
                }),
                'utf8'
              ),
              contentType: 'application/json',
            });
          }

          const ocrStatus = page.hasUsableNativeText
            ? ChapterPageOcrStatus.NOT_REQUIRED
            : page.ocrUnavailableReason
              ? ChapterPageOcrStatus.UNAVAILABLE
              : ChapterPageOcrStatus.PENDING;

          await ChapterPage.findOneAndUpdate(
            {
              chapterContentId: content._id,
              sourceFileId: source.sourceFileId,
              sourcePageNumber: page.sourcePageNumber,
            },
            {
              $set: {
                bookId: data.bookId,
                bookVersionId: data.bookVersionId,
                chapterId: data.chapterId,
                chapterContentId: content._id,
                sourceFileId: source.sourceFileId,
                sourcePageNumber: page.sourcePageNumber,
                sourceType: ChapterSourceFileType.PDF,
                imageStorageKey: imageKey,
                pageWidth: page.width,
                pageHeight: page.height,
                extractedText: page.extractedText || undefined,
                ocrStatus,
                ocrStorageKey,
                processingStatus: page.hasUsableNativeText
                  ? ChapterPageProcessingStatus.COMPLETED
                  : ChapterPageProcessingStatus.NEEDS_REVIEW,
                // pageNumber assigned during regeneration
                pageNumber: page.sourcePageNumber,
              },
            },
            { upsert: true }
          );
        }
      } else {
        await setProgress(content._id.toString(), {
          processingStatus: ChapterContentProcessingStatus.OCR_PROCESSING,
          currentStage: 'OCR_IMAGE',
          progressPercentage: 40,
        });
        const page = await processChapterImageBuffer(buffer);
        source.pageCount = 1;
        source.width = page.width;
        source.height = page.height;

        const imageKey = buildChapterPageImageKey({
          bookId: data.bookId,
          versionId: data.bookVersionId,
          chapterId: data.chapterId,
          sourceFileId: source.sourceFileId,
          sourcePageNumber: 1,
        });
        await storage.putObject({
          key: imageKey,
          body: page.imageBuffer,
          contentType: 'image/png',
        });

        let ocrStorageKey: string | undefined;
        if (page.ocr) {
          ocrStorageKey = buildChapterOcrJsonKey({
            bookId: data.bookId,
            versionId: data.bookVersionId,
            chapterId: data.chapterId,
            sourceFileId: source.sourceFileId,
            sourcePageNumber: 1,
          });
            await storage.putObject({
              key: ocrStorageKey,
              body: Buffer.from(
                JSON.stringify({
                  pageNumber: 1,
                  pageWidth: page.width,
                  pageHeight: page.height,
                  extractedText: page.ocr.text,
                  text: page.ocr.text,
                  words: page.ocr.words,
                  blocks: page.ocr.blocks,
                  processingStatus: 'COMPLETED',
                  provider: page.ocr.provider,
                  confidence: page.ocr.confidence,
                }),
                'utf8'
              ),
              contentType: 'application/json',
            });
          }

        const confidence = page.ocr?.confidence;
        const ocrStatus = page.ocrUnavailable
          ? ChapterPageOcrStatus.UNAVAILABLE
          : confidence != null && confidence < lowConfidence
            ? ChapterPageOcrStatus.LOW_CONFIDENCE
            : page.usedOcr
              ? ChapterPageOcrStatus.COMPLETED
              : ChapterPageOcrStatus.PENDING;

        await ChapterPage.findOneAndUpdate(
          {
            chapterContentId: content._id,
            sourceFileId: source.sourceFileId,
            sourcePageNumber: 1,
          },
          {
            $set: {
              bookId: data.bookId,
              bookVersionId: data.bookVersionId,
              chapterId: data.chapterId,
              chapterContentId: content._id,
              sourceFileId: source.sourceFileId,
              sourcePageNumber: 1,
              sourceType: ChapterSourceFileType.IMAGE,
              imageStorageKey: imageKey,
              pageWidth: page.width,
              pageHeight: page.height,
              extractedText: page.extractedText || undefined,
              ocrStatus,
              ocrConfidence: confidence,
              ocrStorageKey,
              processingStatus:
                ocrStatus === ChapterPageOcrStatus.LOW_CONFIDENCE ||
                ocrStatus === ChapterPageOcrStatus.UNAVAILABLE
                  ? ChapterPageProcessingStatus.NEEDS_REVIEW
                  : ChapterPageProcessingStatus.COMPLETED,
              pageNumber: 1,
            },
          },
          { upsert: true }
        );
      }

      source.processingStatus = ChapterSourceFileProcessingStatus.COMPLETED;
      content.markModified('sourceFiles');
      await content.save();
    } catch (error) {
      failed += 1;
      source.processingStatus = ChapterSourceFileProcessingStatus.FAILED;
      source.processingError =
        error instanceof Error ? error.message : 'Source processing failed';
      content.markModified('sourceFiles');
      await content.save();
    }
  }

  await regenerateChapterFinalPdf({
    bookId: data.bookId,
    bookVersionId: data.bookVersionId,
    chapterId: data.chapterId,
    chapterContentId: content._id.toString(),
  });

  const refreshed = await ChapterContent.findById(content._id);
  if (refreshed) {
    const pageCount = await ChapterPage.countDocuments({ chapterContentId: refreshed._id });
    const completedCount = await ChapterPage.countDocuments({
      chapterContentId: refreshed._id,
      processingStatus: {
        $in: [ChapterPageProcessingStatus.COMPLETED, ChapterPageProcessingStatus.NEEDS_REVIEW],
      },
    });
    refreshed.completedPages = completedCount;
    refreshed.failedPages = failed;
    refreshed.totalPages = pageCount;
    refreshed.lastProcessedAt = new Date();
    const needsReview = await ChapterPage.exists({
      chapterContentId: refreshed._id,
      processingStatus: ChapterPageProcessingStatus.NEEDS_REVIEW,
    });
    refreshed.processingStatus = needsReview
      ? ChapterContentProcessingStatus.NEEDS_REVIEW
      : failed > 0 && completedCount === 0
        ? ChapterContentProcessingStatus.FAILED
        : ChapterContentProcessingStatus.COMPLETED;
    refreshed.processingProgress = {
      ...(refreshed.processingProgress ?? {}),
      currentStage: refreshed.processingStatus,
      progressPercentage: 100,
      completedPages: completedCount,
      failedPages: failed,
      totalPages: pageCount,
      completedAt: new Date(),
    };
    await refreshed.save();
  }
}

/**
 * Rebuild final searchable/combined PDF from chapter pages in source upload order.
 */
export async function regenerateChapterFinalPdf(data: {
  bookId: string;
  bookVersionId: string;
  chapterId: string;
  chapterContentId: string;
}): Promise<void> {
  const content = await ChapterContent.findById(data.chapterContentId);
  if (!content) throw new Error('ChapterContent not found');

  await setProgress(content._id.toString(), {
    processingStatus: ChapterContentProcessingStatus.GENERATING_PDF,
    currentStage: 'GENERATING_PDF',
    progressPercentage: 80,
  });

  const storage = getObjectStorage();
  const orderedSources = [...content.sourceFiles]
    .filter((s) => s.processingStatus === ChapterSourceFileProcessingStatus.COMPLETED)
    .sort((a, b) => a.uploadOrder - b.uploadOrder);

  const pageDocs = await ChapterPage.find({ chapterContentId: content._id }).lean();
  const bySource = new Map<string, typeof pageDocs>();
  for (const p of pageDocs) {
    const list = bySource.get(p.sourceFileId) ?? [];
    list.push(p);
    bySource.set(p.sourceFileId, list);
  }

  const orderedPages: typeof pageDocs = [];
  for (const source of orderedSources) {
    const pages = (bySource.get(source.sourceFileId) ?? []).sort(
      (a, b) => a.sourcePageNumber - b.sourcePageNumber
    );
    orderedPages.push(...pages);
  }

  // Reassign contiguous page numbers
  let pageNumber = 1;
  for (const page of orderedPages) {
    await ChapterPage.updateOne({ _id: page._id }, { $set: { pageNumber } });
    pageNumber += 1;
  }

  const pagePdfBuffers: Buffer[] = [];
  const imagePagesForSearchable: Array<{
    pageNumber: number;
    imageBuffer: Buffer;
    imageMimeType: 'image/png' | 'image/jpeg';
    pageWidth: number;
    pageHeight: number;
    text?: string;
    words?: Array<{ text: string; bbox: { x: number; y: number; width: number; height: number } }>;
  }> = [];

  let n = 1;
  for (const page of orderedPages) {
    if (!page.imageStorageKey) continue;
    const buf = await storage.getObjectBuffer(page.imageStorageKey);
    if (page.sourceType === ChapterSourceFileType.PDF) {
      pagePdfBuffers.push(buf);
    } else {
      type WordBox = {
        text: string;
        bbox: { x: number; y: number; width: number; height: number };
        baselineY?: number;
      };

      // Always measure the raster we embed — OCR boxes must share this space.
      const meta = await sharp(buf).metadata();
      const pageWidth = meta.width || page.pageWidth || 1200;
      const pageHeight = meta.height || page.pageHeight || 1600;

      let words: WordBox[] | undefined;
      let extractedText = page.extractedText || undefined;

      // Re-run OCR on regenerate so older uploads get word-aligned boxes.
      const ocrProvider = getOcrProvider();
      if (ocrProvider.isAvailable()) {
        const ocr = await ocrProvider.recognizeImage({
          imageBuffer: buf,
          mimeType: 'image/png',
          pageWidth,
          pageHeight,
        });
        words = ocr.words;
        extractedText = ocr.text || extractedText;
        if (page.ocrStorageKey) {
          await storage.putObject({
            key: page.ocrStorageKey,
            body: Buffer.from(
              JSON.stringify({
                pageNumber: page.pageNumber,
                pageWidth,
                pageHeight,
                extractedText: ocr.text,
                text: ocr.text,
                words: ocr.words,
                blocks: ocr.blocks,
                processingStatus: 'COMPLETED',
                provider: ocr.provider,
                confidence: ocr.confidence,
              }),
              'utf8'
            ),
            contentType: 'application/json',
          });
        }
        await ChapterPage.updateOne(
          { _id: page._id },
          {
            $set: {
              extractedText: ocr.text || page.extractedText,
              ocrConfidence: ocr.confidence,
              pageWidth,
              pageHeight,
            },
          }
        );
      }

      imagePagesForSearchable.push({
        pageNumber: n,
        imageBuffer: buf,
        imageMimeType: 'image/png',
        pageWidth,
        pageHeight,
        text: extractedText,
        words,
      });
      const single = await generateSearchablePdf([
        {
          pageNumber: 1,
          imageBuffer: buf,
          imageMimeType: 'image/png',
          pageWidth,
          pageHeight,
          text: extractedText,
          words,
        },
      ]);
      pagePdfBuffers.push(single);
    }
    n += 1;
  }

  if (!pagePdfBuffers.length) {
    content.totalPages = 0;
    content.searchablePdf = false;
    await content.save();
    return;
  }

  const finalPdf = await mergePdfPageBuffers(pagePdfBuffers);
  const finalKey = buildChapterFinalPdfKey({
    bookId: data.bookId,
    versionId: data.bookVersionId,
    chapterId: data.chapterId,
  });

  if (content.finalPdfStorageKey && content.finalPdfStorageKey !== finalKey) {
    content.previousFinalPdfStorageKey = content.finalPdfStorageKey;
  }

  await storage.putObject({
    key: finalKey,
    body: finalPdf,
    contentType: 'application/pdf',
  });

  content.finalPdfStorageKey = finalKey;
  content.finalPdfFileName = `chapter-${data.chapterId}.pdf`;
  content.searchablePdf = true;
  content.totalPages = orderedPages.length;
  content.completedPages = orderedPages.length;
  content.lastProcessedAt = new Date();
  content.markModified('sourceFiles');
  await content.save();

  void imagePagesForSearchable;
}
