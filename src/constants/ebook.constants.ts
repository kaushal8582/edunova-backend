import { BookFormat } from '../modules/shared/constants';

export const EbookProcessingStage = {
  QUEUED: 'QUEUED',
  DOWNLOADING: 'DOWNLOADING',
  EXTRACTING_METADATA: 'EXTRACTING_METADATA',
  EXTRACTING_CHAPTERS: 'EXTRACTING_CHAPTERS',
  EXTRACTING_TEXT: 'EXTRACTING_TEXT',
  OCR_REQUIRED: 'OCR_REQUIRED',
  REVIEW_REQUIRED: 'REVIEW_REQUIRED',
  COMPLETED: 'COMPLETED',
  FAILED: 'FAILED',
} as const;
export type EbookProcessingStage =
  (typeof EbookProcessingStage)[keyof typeof EbookProcessingStage];
export const EBOOK_PROCESSING_STAGES = Object.values(EbookProcessingStage);

/** @deprecated Prefer ChapterContentProcessingStatus for chapter uploads. */
export const ChapterContentExtractionStatus = {
  PENDING: 'PENDING',
  PROCESSING: 'PROCESSING',
  COMPLETED: 'COMPLETED',
  FAILED: 'FAILED',
  SKIPPED: 'SKIPPED',
} as const;
export type ChapterContentExtractionStatus =
  (typeof ChapterContentExtractionStatus)[keyof typeof ChapterContentExtractionStatus];

export const ChapterSourceFileType = {
  PDF: 'PDF',
  IMAGE: 'IMAGE',
} as const;
export type ChapterSourceFileType =
  (typeof ChapterSourceFileType)[keyof typeof ChapterSourceFileType];
export const CHAPTER_SOURCE_FILE_TYPES = Object.values(ChapterSourceFileType);

export const ChapterContentProcessingStatus = {
  PENDING: 'PENDING',
  UPLOADING: 'UPLOADING',
  QUEUED: 'QUEUED',
  PROCESSING: 'PROCESSING',
  OCR_PROCESSING: 'OCR_PROCESSING',
  GENERATING_PDF: 'GENERATING_PDF',
  COMPLETED: 'COMPLETED',
  FAILED: 'FAILED',
  NEEDS_REVIEW: 'NEEDS_REVIEW',
} as const;
export type ChapterContentProcessingStatus =
  (typeof ChapterContentProcessingStatus)[keyof typeof ChapterContentProcessingStatus];
export const CHAPTER_CONTENT_PROCESSING_STATUSES = Object.values(
  ChapterContentProcessingStatus
);

export const ChapterSourceFileProcessingStatus = {
  PENDING: 'PENDING',
  UPLOADED: 'UPLOADED',
  QUEUED: 'QUEUED',
  PROCESSING: 'PROCESSING',
  COMPLETED: 'COMPLETED',
  FAILED: 'FAILED',
} as const;
export type ChapterSourceFileProcessingStatus =
  (typeof ChapterSourceFileProcessingStatus)[keyof typeof ChapterSourceFileProcessingStatus];
export const CHAPTER_SOURCE_FILE_PROCESSING_STATUSES = Object.values(
  ChapterSourceFileProcessingStatus
);

export const ChapterPageProcessingStatus = {
  PENDING: 'PENDING',
  PROCESSING: 'PROCESSING',
  COMPLETED: 'COMPLETED',
  FAILED: 'FAILED',
  NEEDS_REVIEW: 'NEEDS_REVIEW',
} as const;
export type ChapterPageProcessingStatus =
  (typeof ChapterPageProcessingStatus)[keyof typeof ChapterPageProcessingStatus];
export const CHAPTER_PAGE_PROCESSING_STATUSES = Object.values(ChapterPageProcessingStatus);

export const ChapterPageOcrStatus = {
  NOT_REQUIRED: 'NOT_REQUIRED',
  PENDING: 'PENDING',
  COMPLETED: 'COMPLETED',
  FAILED: 'FAILED',
  UNAVAILABLE: 'UNAVAILABLE',
  LOW_CONFIDENCE: 'LOW_CONFIDENCE',
} as const;
export type ChapterPageOcrStatus =
  (typeof ChapterPageOcrStatus)[keyof typeof ChapterPageOcrStatus];
export const CHAPTER_PAGE_OCR_STATUSES = Object.values(ChapterPageOcrStatus);

export const ALLOWED_BOOK_MIME_TYPES: Record<BookFormat, readonly string[]> = {
  [BookFormat.PDF]: ['application/pdf'],
  [BookFormat.EPUB]: ['application/epub+zip', 'application/epub'],
};

export const ALLOWED_BOOK_EXTENSIONS: Record<BookFormat, readonly string[]> = {
  [BookFormat.PDF]: ['.pdf'],
  [BookFormat.EPUB]: ['.epub'],
};

export const ALLOWED_CHAPTER_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
] as const;

export const ALLOWED_CHAPTER_IMAGE_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp'] as const;

export const BOOK_QUEUE_NAME = 'ebook-processing';
export const BOOK_PROCESS_JOB = 'process-book-version';

export const CHAPTER_CONTENT_QUEUE_NAME = 'chapter-content-processing';
export const CHAPTER_PROCESS_PDF_JOB = 'PROCESS_CHAPTER_PDF';
export const CHAPTER_PROCESS_IMAGE_JOB = 'PROCESS_CHAPTER_IMAGE';
export const CHAPTER_GENERATE_PDF_JOB = 'GENERATE_SEARCHABLE_PDF';
export const CHAPTER_REGENERATE_PDF_JOB = 'REGENERATE_CHAPTER_PDF';

export const DEFAULT_MAX_PDF_BYTES = 100 * 1024 * 1024; // 100MB
export const DEFAULT_MAX_EPUB_BYTES = 50 * 1024 * 1024; // 50MB
export const DEFAULT_MAX_COVER_BYTES = 5 * 1024 * 1024; // 5MB
export const DEFAULT_MAX_CHAPTER_IMAGE_BYTES = 15 * 1024 * 1024; // 15MB
export const DEFAULT_MAX_CHAPTER_PDF_PAGES = 200;
export const DEFAULT_OCR_DPI = 250;
export const DEFAULT_OCR_LOW_CONFIDENCE_THRESHOLD = 60;
