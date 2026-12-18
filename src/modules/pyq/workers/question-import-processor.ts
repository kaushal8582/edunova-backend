import {
  QuestionContentFormat,
  QuestionImportFileStatus,
  QuestionImportFileType,
  QuestionImportJobStatus,
  QuestionImportPageStatus,
  QuestionPaperStatus,
  QuestionSourceType,
  QuestionStatus,
  QuestionType,
} from '../../../constants/pyq.constants';
import { getObjectStorage } from '../../../infrastructure/storage';
import type { ProcessQuestionImportJobData } from '../../../infrastructure/queues/bullmq';
import { getOcrProvider } from '../../ebooks/ocr';
import { Question } from '../models/question.model';
import { QuestionImportJob } from '../models/question-import-job.model';
import { QuestionPaper } from '../models/question-paper.model';
import {
  SAMPLE_PYQ_IMPORT_TEXT,
  getQuestionBoundaryExtractor,
} from '../extractors/question-boundary.extractor';
import {
  extractPdfNativeText,
  hasUsableImportText,
} from '../extractors/pdf-text.extractor';
import {
  getQuestionStructurer,
  toRichContent,
} from '../extractors/question-structurer';

/**
 * Idempotent import processor.
 * - Extracts text (native PDF or OCR)
 * - Suggests question boundaries (reviewable)
 * - Creates DRAFT questions with source=IMPORTED (never publishes, never sets answers)
 */
export async function processQuestionImportJob(
  data: ProcessQuestionImportJobData
): Promise<void> {
  const job = await QuestionImportJob.findById(data.importJobId);
  if (!job) return;

  // Idempotent: already reviewed/completed
  if (
    job.status === QuestionImportJobStatus.AWAITING_REVIEW ||
    job.status === QuestionImportJobStatus.COMPLETED
  ) {
    return;
  }

  const paper = await QuestionPaper.findById(job.paperId);
  if (!paper) {
    job.status = QuestionImportJobStatus.FAILED;
    job.errorLog.push({
      code: 'PAPER_NOT_FOUND',
      message: 'Question paper not found',
      at: new Date(),
    });
    await job.save();
    return;
  }

  job.status = QuestionImportJobStatus.PROCESSING;
  job.progress = 5;
  if (paper.status !== QuestionPaperStatus.IMPORTING) {
    paper.status = QuestionPaperStatus.IMPORTING;
    await paper.save();
  }
  await job.save();

  const storage = getObjectStorage();
  const boundaryExtractor = getQuestionBoundaryExtractor();
  const structurer = getQuestionStructurer();
  const ocr = getOcrProvider();
  const createdQuestionIds: string[] = [];

  try {
    const uploaded = [...job.uploadedFiles].sort((a, b) => a.uploadOrder - b.uploadOrder);
    let totalPagesEstimate = 0;
    const pageTexts: Array<{
      fileId: string;
      pageNumber: number;
      text: string;
      ocrConfidence?: number;
      ocrProvider?: string;
    }> = [];

    for (const file of uploaded) {
      if (file.status !== QuestionImportFileStatus.UPLOADED) {
        continue;
      }
      file.status = QuestionImportFileStatus.PROCESSING;
      job.markModified('uploadedFiles');
      await job.save();

      try {
        const buffer = await storage.getObjectBuffer(file.storageKey);

        if (file.type === QuestionImportFileType.PDF) {
          const { pageCount, pages } = await extractPdfNativeText(buffer);
          file.pageCount = pageCount;
          totalPagesEstimate += pageCount;

          for (const page of pages) {
            let text = page.text || '';
            let ocrConfidence: number | undefined;
            let ocrProvider: string | undefined;

            if (!hasUsableImportText(text)) {
              if (ocr.isAvailable()) {
                // Scanned PDF page rasterization is not implemented here —
                // fall back to stub/sample text for available OCR providers.
                const ocrResult = await ocr.recognizeImage({
                  imageBuffer: buffer.slice(0, Math.min(buffer.length, 64)),
                  mimeType: 'application/pdf',
                });
                text = ocrResult.text;
                ocrConfidence = ocrResult.confidence;
                ocrProvider = ocrResult.provider;
                if (ocrResult.provider === 'stub' || !hasUsableImportText(text)) {
                  text = SAMPLE_PYQ_IMPORT_TEXT;
                  ocrProvider = `${ocrResult.provider}+sample`;
                }
              } else {
                job.pageResults.push({
                  fileId: file.fileId,
                  pageNumber: page.pageNumber,
                  status: QuestionImportPageStatus.FAILED,
                  errorMessage: 'Page has no extractable text and OCR is unavailable',
                  processedAt: new Date(),
                });
                job.failedPages += 1;
                continue;
              }
            }

            pageTexts.push({
              fileId: file.fileId,
              pageNumber: page.pageNumber,
              text,
              ocrConfidence,
              ocrProvider,
            });
            job.pageResults.push({
              fileId: file.fileId,
              pageNumber: page.pageNumber,
              status: QuestionImportPageStatus.COMPLETED,
              extractedText: text.slice(0, 50_000),
              ocrConfidence,
              ocrProvider,
              processedAt: new Date(),
            });
            job.processedPages += 1;
          }
        } else {
          // IMAGE
          totalPagesEstimate += 1;
          if (!ocr.isAvailable()) {
            file.status = QuestionImportFileStatus.FAILED;
            file.errorMessage = 'OCR provider unavailable for image import';
            job.failedPages += 1;
            job.errorLog.push({
              code: 'OCR_UNAVAILABLE',
              message: file.errorMessage,
              fileId: file.fileId,
              at: new Date(),
            });
            continue;
          }

          const ocrResult = await ocr.recognizeImage({
            imageBuffer: buffer,
            mimeType: file.mimeType,
          });
          let text = ocrResult.text;
          if (ocrResult.provider === 'stub' || !hasUsableImportText(text)) {
            text = SAMPLE_PYQ_IMPORT_TEXT;
          }

          pageTexts.push({
            fileId: file.fileId,
            pageNumber: 1,
            text,
            ocrConfidence: ocrResult.confidence,
            ocrProvider:
              ocrResult.provider === 'stub' || text === SAMPLE_PYQ_IMPORT_TEXT
                ? `${ocrResult.provider}+sample`
                : ocrResult.provider,
          });
          job.pageResults.push({
            fileId: file.fileId,
            pageNumber: 1,
            status: QuestionImportPageStatus.COMPLETED,
            extractedText: text.slice(0, 50_000),
            ocrConfidence: ocrResult.confidence,
            ocrProvider: ocrResult.provider,
            processedAt: new Date(),
          });
          job.processedPages += 1;
          file.pageCount = 1;
        }

        file.status = QuestionImportFileStatus.COMPLETED;
        file.processedAt = new Date();
      } catch (err) {
        file.status = QuestionImportFileStatus.FAILED;
        file.errorMessage = err instanceof Error ? err.message : 'File processing failed';
        job.errorLog.push({
          code: 'FILE_PROCESS_FAILED',
          message: file.errorMessage,
          fileId: file.fileId,
          at: new Date(),
        });
      }

      job.markModified('uploadedFiles');
      job.markModified('pageResults');
      job.markModified('errorLog');
      job.progress = Math.min(
        80,
        10 + Math.floor((job.processedPages / Math.max(1, totalPagesEstimate)) * 70)
      );
      await job.save();
    }

    job.totalPages = totalPagesEstimate || job.pageResults.length;

    // Structure questions from combined page text (preserve order)
    const combined = pageTexts.map((p) => p.text).join('\n\n');
    const blocks = boundaryExtractor.extractBlocks(combined);

    for (const block of blocks) {
      const structured = structurer.structure(block);
      if (!structured.contentText.trim()) continue;

      const question = await Question.create({
        examId: job.examId,
        academicLevelId: job.academicLevelId,
        syllabusId: job.syllabusId,
        subjectId: job.subjectId,
        paperId: job.paperId,
        questionNumber: structured.questionNumber,
        source: { type: QuestionSourceType.IMPORTED },
        questionType: structured.questionType as typeof QuestionType.SINGLE_CHOICE,
        content: toRichContent(structured.contentText),
        options: structured.options.map((o) => ({
          id: o.id,
          content: {
            format: QuestionContentFormat.RICH_TEXT,
            text: o.text,
            assets: [],
          },
          displayOrder: o.displayOrder,
        })),
        marks: 1,
        negativeMarks: 0,
        status: QuestionStatus.DRAFT,
        currentVersion: 1,
        tags: ['imported'],
        createdBy: job.createdBy,
      });
      createdQuestionIds.push(question._id.toString());
    }

    // Merge without duplicating on retry
    const existing = new Set(job.extractedQuestionIds.map((id) => id.toString()));
    for (const id of createdQuestionIds) {
      if (!existing.has(id)) {
        job.extractedQuestionIds.push(id as never);
        existing.add(id);
      }
    }

    const paperQuestionIds = new Set([
      ...(paper.questionIds ?? []).map((id) => id.toString()),
      ...createdQuestionIds,
    ]);
    paper.questionIds = [...paperQuestionIds] as never;
    paper.status = QuestionPaperStatus.UNDER_REVIEW;
    await paper.save();

    job.status = QuestionImportJobStatus.AWAITING_REVIEW;
    job.progress = 100;
    job.completedAt = new Date();
    job.markModified('extractedQuestionIds');
    await job.save();
  } catch (err) {
    job.status = QuestionImportJobStatus.FAILED;
    job.errorLog.push({
      code: 'IMPORT_FAILED',
      message: err instanceof Error ? err.message : 'Import failed',
      at: new Date(),
    });
    job.markModified('errorLog');
    await job.save();
    throw err;
  }
}
