import { randomUUID } from 'node:crypto';
import path from 'node:path';
import mongoose from 'mongoose';
import { getEnv, isTest } from '../../../config/env';
import {
  ALLOWED_CHAPTER_IMAGE_EXTENSIONS,
  ALLOWED_CHAPTER_IMAGE_MIME_TYPES,
  CHAPTER_PROCESS_IMAGE_JOB,
  CHAPTER_PROCESS_PDF_JOB,
  CHAPTER_REGENERATE_PDF_JOB,
  ChapterContentProcessingStatus,
  ChapterSourceFileProcessingStatus,
  ChapterSourceFileType,
} from '../../../constants/ebook.constants';
import { enqueueChapterContentJob } from '../../../infrastructure/queues/bullmq';
import {
  buildChapterSourceKey,
  getObjectStorage,
} from '../../../infrastructure/storage';
import { ApiError } from '../../../utils/ApiError';
import { isValidObjectId } from '../../../utils/mongo';
import { writeAdminAuditLog } from '../../admin/services/audit.service';
import { Book } from '../models/book.model';
import { BookChapter } from '../models/book-chapter.model';
import { ChapterContent } from '../models/chapter-content.model';
import { ChapterPage } from '../models/chapter-page.model';
import {
  serializeChapterContent,
  serializeChapterPage,
} from '../utils/chapter-content.serializers';
import { createAbsoluteDownloadUrl } from '../utils/signed-url';
import type {
  ChapterCompleteUploadInput,
  ChapterUploadUrlsInput,
  ReorderPagesInput,
  ReorderSourcesInput,
} from '../validators/chapter-content.validators';
import {
  processChapterSourceJob,
  regenerateChapterFinalPdf,
} from '../workers/chapter-content-processor';

async function loadChapterContext(bookId: string, chapterId: string) {
  if (!isValidObjectId(bookId) || !isValidObjectId(chapterId)) {
    throw ApiError.badRequest('Invalid book or chapter id');
  }
  const book = await Book.findById(bookId).lean();
  if (!book) throw ApiError.notFound('Book not found');
  const chapter = await BookChapter.findOne({ _id: chapterId, bookId }).lean();
  if (!chapter) throw ApiError.notFound('Chapter not found');
  return { book, chapter };
}

async function getOrCreateContent(params: {
  bookId: string;
  bookVersionId: string;
  chapterId: string;
  adminId: string;
}) {
  let content = await ChapterContent.findOne({ chapterId: params.chapterId });
  if (!content) {
    content = await ChapterContent.create({
      bookId: params.bookId,
      bookVersionId: params.bookVersionId,
      chapterId: params.chapterId,
      uploadedBy: new mongoose.Types.ObjectId(params.adminId),
      sourceFiles: [],
      processingStatus: ChapterContentProcessingStatus.PENDING,
      totalPages: 0,
      completedPages: 0,
      failedPages: 0,
      searchablePdf: false,
    });
  }
  return content;
}

function validateUploadItem(item: ChapterUploadUrlsInput['files'][number]) {
  const env = getEnv();
  const ext = path.extname(item.originalFileName).toLowerCase();

  if (item.type === ChapterSourceFileType.PDF) {
    if (item.mimeType !== 'application/pdf' && ext !== '.pdf') {
      throw ApiError.badRequest(`Invalid PDF upload: ${item.originalFileName}`);
    }
    if (item.sizeBytes > env.MAX_PDF_BYTES) {
      throw ApiError.badRequest(`PDF exceeds max size (${env.MAX_PDF_BYTES} bytes)`);
    }
    return;
  }

  if (
    !(ALLOWED_CHAPTER_IMAGE_MIME_TYPES as readonly string[]).includes(item.mimeType) &&
    !(ALLOWED_CHAPTER_IMAGE_EXTENSIONS as readonly string[]).includes(ext)
  ) {
    throw ApiError.badRequest(`Unsupported image type: ${item.originalFileName}`);
  }
  if (item.sizeBytes > env.MAX_CHAPTER_IMAGE_BYTES) {
    throw ApiError.badRequest(
      `Image exceeds max size (${env.MAX_CHAPTER_IMAGE_BYTES} bytes)`
    );
  }
}

export async function createChapterUploadUrls(params: {
  adminId: string;
  bookId: string;
  chapterId: string;
  input: ChapterUploadUrlsInput;
}) {
  const { chapter } = await loadChapterContext(params.bookId, params.chapterId);
  const content = await getOrCreateContent({
    bookId: params.bookId,
    bookVersionId: chapter.bookVersionId.toString(),
    chapterId: params.chapterId,
    adminId: params.adminId,
  });

  const storage = getObjectStorage();
  const env = getEnv();
  const uploads = [];
  let nextOrder =
    content.sourceFiles.reduce((max, s) => Math.max(max, s.uploadOrder), 0) + 1;

  for (const item of params.input.files) {
    validateUploadItem(item);
    const sourceFileId = randomUUID().replace(/-/g, '').slice(0, 24);
    const storageKey = buildChapterSourceKey({
      bookId: params.bookId,
      versionId: chapter.bookVersionId.toString(),
      chapterId: params.chapterId,
      sourceFileId,
      filename: item.originalFileName,
    });
    const signed = await storage.createUploadUrl({
      key: storageKey,
      contentType: item.mimeType,
      expiresInSeconds: env.STORAGE_UPLOAD_URL_EXPIRES_SECONDS,
    });

    content.sourceFiles.push({
      sourceFileId,
      type: item.type as ChapterSourceFileType,
      originalFileName: item.originalFileName,
      storageKey,
      mimeType: item.mimeType,
      sizeBytes: item.sizeBytes,
      uploadOrder: nextOrder,
      processingStatus: ChapterSourceFileProcessingStatus.PENDING,
      uploadedAt: new Date(),
    });
    nextOrder += 1;

    uploads.push({
      sourceFileId,
      type: item.type,
      storageKey,
      uploadUrl: signed.url,
      headers: signed.headers ?? {},
      expiresInSeconds: signed.expiresInSeconds,
      uploadOrder: nextOrder - 1,
    });
  }

  content.processingStatus = ChapterContentProcessingStatus.UPLOADING;
  content.markModified('sourceFiles');
  await content.save();

  return {
    content: serializeChapterContent(content.toObject()),
    uploads,
  };
}

export async function completeChapterUpload(params: {
  adminId: string;
  bookId: string;
  chapterId: string;
  input: ChapterCompleteUploadInput;
  ipAddress?: string;
  userAgent?: string;
}) {
  const { chapter } = await loadChapterContext(params.bookId, params.chapterId);
  const content = await ChapterContent.findOne({ chapterId: params.chapterId });
  if (!content) throw ApiError.notFound('Chapter content not found');

  const storage = getObjectStorage();
  const completedIds: string[] = [];

  for (const item of params.input.files) {
    const source = content.sourceFiles.find((s) => s.sourceFileId === item.sourceFileId);
    if (!source) {
      throw ApiError.badRequest(`Unknown sourceFileId: ${item.sourceFileId}`);
    }
    if (source.storageKey !== item.storageKey) {
      throw ApiError.badRequest('storageKey does not match issued upload');
    }
    if (!item.storageKey.includes(`/chapters/${params.chapterId}/`)) {
      throw ApiError.badRequest('Invalid storage key for chapter');
    }

    const meta = await storage.headObject(item.storageKey);
    if (!meta) throw ApiError.badRequest(`Uploaded object missing: ${item.sourceFileId}`);
    source.sizeBytes = meta.sizeBytes;
    source.processingStatus = ChapterSourceFileProcessingStatus.UPLOADED;
    completedIds.push(source.sourceFileId);
  }

  content.processingStatus = ChapterContentProcessingStatus.QUEUED;
  content.processingProgress = {
    currentStage: 'QUEUED',
    progressPercentage: 5,
    startedAt: new Date(),
  };
  content.uploadedBy = new mongoose.Types.ObjectId(params.adminId);
  content.markModified('sourceFiles');
  await content.save();

  await writeAdminAuditLog({
    adminId: params.adminId,
    action: 'CHAPTER_CONTENT_UPLOAD',
    resourceType: 'ChapterContent',
    resourceId: content._id,
    changes: { after: { sourceFileIds: completedIds } },
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
  });

  // Enqueue one job per completed source (or process inline).
  for (const sourceFileId of completedIds) {
    const source = content.sourceFiles.find((s) => s.sourceFileId === sourceFileId)!;
    const jobName =
      source.type === ChapterSourceFileType.PDF
        ? CHAPTER_PROCESS_PDF_JOB
        : CHAPTER_PROCESS_IMAGE_JOB;
    const payload = {
      bookId: params.bookId,
      bookVersionId: chapter.bookVersionId.toString(),
      chapterId: params.chapterId,
      chapterContentId: content._id.toString(),
      sourceFileId,
      requestedBy: params.adminId,
    };
    let jobId: string | null = null;
    try {
      jobId = await enqueueChapterContentJob(jobName, payload);
    } catch {
      jobId = null;
    }
    if (!jobId) {
      try {
        await processChapterSourceJob(payload);
      } catch {
        // failures persisted on content/source
      }
    }
  }

  const refreshed = await ChapterContent.findById(content._id);
  return serializeChapterContent(refreshed!.toObject());
}

export async function getChapterContent(bookId: string, chapterId: string) {
  await loadChapterContext(bookId, chapterId);
  const content = await ChapterContent.findOne({ chapterId });
  if (!content) {
    return {
      id: null,
      bookId,
      chapterId,
      sourceFiles: [],
      processingStatus: ChapterContentProcessingStatus.PENDING,
      totalPages: 0,
      completedPages: 0,
      failedPages: 0,
      searchablePdf: false,
      hasFinalPdf: false,
    };
  }
  return serializeChapterContent(content.toObject());
}

export async function getChapterContentStatus(bookId: string, chapterId: string) {
  await loadChapterContext(bookId, chapterId);
  const content = await ChapterContent.findOne({ chapterId }).lean();
  if (!content) {
    return {
      processingStatus: ChapterContentProcessingStatus.PENDING,
      processingProgress: null,
      totalPages: 0,
      completedPages: 0,
      failedPages: 0,
    };
  }
  return {
    processingStatus: content.processingStatus,
    processingProgress: content.processingProgress ?? null,
    totalPages: content.totalPages,
    completedPages: content.completedPages,
    failedPages: content.failedPages,
    searchablePdf: content.searchablePdf,
    hasFinalPdf: Boolean(content.finalPdfStorageKey),
    lastProcessedAt: content.lastProcessedAt ?? null,
  };
}

export async function listChapterPages(bookId: string, chapterId: string) {
  await loadChapterContext(bookId, chapterId);
  const pages = await ChapterPage.find({ chapterId }).sort({ pageNumber: 1 }).lean();
  return { pages: pages.map(serializeChapterPage) };
}

export async function reorderChapterSources(params: {
  adminId: string;
  bookId: string;
  chapterId: string;
  input: ReorderSourcesInput;
}) {
  await loadChapterContext(params.bookId, params.chapterId);
  const content = await ChapterContent.findOne({ chapterId: params.chapterId });
  if (!content) throw ApiError.notFound('Chapter content not found');

  const map = new Map(content.sourceFiles.map((s) => [s.sourceFileId, s]));
  if (params.input.orderedSourceFileIds.length !== content.sourceFiles.length) {
    throw ApiError.badRequest('orderedSourceFileIds must include every source file');
  }
  const reordered = [];
  let order = 1;
  for (const id of params.input.orderedSourceFileIds) {
    const source = map.get(id);
    if (!source) throw ApiError.badRequest(`Unknown sourceFileId: ${id}`);
    source.uploadOrder = order;
    reordered.push(source);
    order += 1;
  }
  content.sourceFiles = reordered;
  content.markModified('sourceFiles');
  await content.save();
  return serializeChapterContent(content.toObject());
}

export async function reorderChapterPages(params: {
  adminId: string;
  bookId: string;
  chapterId: string;
  input: ReorderPagesInput;
}) {
  await loadChapterContext(params.bookId, params.chapterId);
  const pages = await ChapterPage.find({ chapterId: params.chapterId });
  if (pages.length !== params.input.orderedPageIds.length) {
    throw ApiError.badRequest('orderedPageIds must include every page');
  }
  const map = new Map(pages.map((p) => [p._id.toString(), p]));
  let n = 1;
  for (const id of params.input.orderedPageIds) {
    const page = map.get(id);
    if (!page) throw ApiError.badRequest(`Unknown page id: ${id}`);
    page.pageNumber = n;
    await page.save();
    n += 1;
  }
  return listChapterPages(params.bookId, params.chapterId);
}

export async function deleteChapterSourceFile(params: {
  adminId: string;
  bookId: string;
  chapterId: string;
  sourceFileId: string;
  ipAddress?: string;
  userAgent?: string;
}) {
  const { chapter } = await loadChapterContext(params.bookId, params.chapterId);
  const content = await ChapterContent.findOne({ chapterId: params.chapterId });
  if (!content) throw ApiError.notFound('Chapter content not found');

  const source = content.sourceFiles.find((s) => s.sourceFileId === params.sourceFileId);
  if (!source) throw ApiError.notFound('Source file not found');

  const storage = getObjectStorage();
  try {
    await storage.deleteObject(source.storageKey);
  } catch {
    // ignore missing object
  }

  await ChapterPage.deleteMany({
    chapterContentId: content._id,
    sourceFileId: params.sourceFileId,
  });

  content.sourceFiles = content.sourceFiles.filter(
    (s) => s.sourceFileId !== params.sourceFileId
  );
  content.markModified('sourceFiles');
  await content.save();

  await writeAdminAuditLog({
    adminId: params.adminId,
    action: 'CHAPTER_CONTENT_SOURCE_DELETE',
    resourceType: 'ChapterContent',
    resourceId: content._id,
    changes: { after: { deletedSourceFileId: params.sourceFileId } },
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
  });

  // Regenerate final PDF without deleted pages.
  const payload = {
    bookId: params.bookId,
    bookVersionId: chapter.bookVersionId.toString(),
    chapterId: params.chapterId,
    chapterContentId: content._id.toString(),
    regenerateOnly: true,
    requestedBy: params.adminId,
  };
  let jobId: string | null = null;
  try {
    jobId = await enqueueChapterContentJob(CHAPTER_REGENERATE_PDF_JOB, payload);
  } catch {
    jobId = null;
  }
  if (!jobId && !isTest()) {
    await regenerateChapterFinalPdf(payload);
  }

  const refreshed = await ChapterContent.findById(content._id);
  return serializeChapterContent(refreshed!.toObject());
}

export async function regenerateChapterContent(params: {
  adminId: string;
  bookId: string;
  chapterId: string;
}) {
  const { chapter } = await loadChapterContext(params.bookId, params.chapterId);
  const content = await ChapterContent.findOne({ chapterId: params.chapterId });
  if (!content) throw ApiError.notFound('Chapter content not found');

  const payload = {
    bookId: params.bookId,
    bookVersionId: chapter.bookVersionId.toString(),
    chapterId: params.chapterId,
    chapterContentId: content._id.toString(),
    regenerateOnly: true,
    requestedBy: params.adminId,
  };

  let jobId: string | null = null;
  try {
    jobId = await enqueueChapterContentJob(CHAPTER_REGENERATE_PDF_JOB, payload);
  } catch {
    jobId = null;
  }
  if (!jobId) {
    await regenerateChapterFinalPdf(payload);
  }

  const refreshed = await ChapterContent.findById(content._id);
  return { content: serializeChapterContent(refreshed!.toObject()), jobId };
}

export async function previewChapterFinalPdf(params: {
  bookId: string;
  chapterId: string;
}) {
  await loadChapterContext(params.bookId, params.chapterId);
  const content = await ChapterContent.findOne({ chapterId: params.chapterId });
  if (!content?.finalPdfStorageKey) {
    throw ApiError.notFound('Final chapter PDF is not ready');
  }
  const fileName = content.finalPdfFileName || 'chapter.pdf';
  const signed = await createAbsoluteDownloadUrl({
    key: content.finalPdfStorageKey,
    filename: fileName,
    disposition: 'inline',
  });
  return {
    url: signed.url,
    expiresInSeconds: signed.expiresInSeconds,
    fileName,
    searchablePdf: content.searchablePdf,
    totalPages: content.totalPages,
  };
}
