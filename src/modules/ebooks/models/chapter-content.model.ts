import mongoose, { Schema, type HydratedDocument, type Model, type Types } from 'mongoose';
import { BOOK_FORMATS, BookFormat, MODEL_NAMES } from '../../shared/constants';
import {
  CHAPTER_CONTENT_PROCESSING_STATUSES,
  CHAPTER_SOURCE_FILE_PROCESSING_STATUSES,
  CHAPTER_SOURCE_FILE_TYPES,
  ChapterContentExtractionStatus,
  ChapterContentProcessingStatus,
  ChapterSourceFileProcessingStatus,
  ChapterSourceFileType,
} from '../../../constants/ebook.constants';

/**
 * Chapter upload aggregate: source PDFs/images, processing state, and final searchable PDF.
 * One document per chapter (bookVersion-scoped via chapterId).
 * Legacy fields (format/extractedText/contentStorageKey) remain for whole-book extraction excerpts.
 */
export interface IChapterSourceFile {
  sourceFileId: string;
  type: ChapterSourceFileType;
  originalFileName: string;
  storageKey: string;
  mimeType: string;
  sizeBytes: number;
  uploadOrder: number;
  pageCount?: number;
  width?: number;
  height?: number;
  processingStatus: ChapterSourceFileProcessingStatus;
  processingError?: string;
  uploadedAt: Date;
}

export interface IChapterContentProgress {
  currentStage?: string;
  progressPercentage?: number;
  totalPages?: number;
  completedPages?: number;
  failedPages?: number;
  errorMessage?: string;
  startedAt?: Date;
  completedAt?: Date;
}

export interface IChapterContent {
  bookId: Types.ObjectId;
  bookVersionId: Types.ObjectId;
  chapterId: Types.ObjectId;
  uploadedBy?: Types.ObjectId;
  sourceFiles: IChapterSourceFile[];
  processingStatus: ChapterContentProcessingStatus;
  processingProgress?: IChapterContentProgress;
  totalPages: number;
  completedPages: number;
  failedPages: number;
  finalPdfStorageKey?: string;
  finalPdfFileName?: string;
  previousFinalPdfStorageKey?: string;
  ocrStorageKey?: string;
  searchablePdf: boolean;
  lastProcessedAt?: Date;
  /** Legacy whole-book text excerpt fields (optional). */
  format?: BookFormat;
  extractedText?: string;
  contentStorageKey?: string;
  extractionStatus?: ChapterContentExtractionStatus;
  wordCount?: number;
  metadata?: {
    pageStart?: number;
    pageEnd?: number;
    href?: string;
    ocrUsed?: boolean;
  };
  createdAt: Date;
  updatedAt: Date;
}

export type ChapterContentDocument = HydratedDocument<IChapterContent>;

const sourceFileSchema = new Schema<IChapterSourceFile>(
  {
    sourceFileId: { type: String, required: true, trim: true, maxlength: 64 },
    type: { type: String, enum: CHAPTER_SOURCE_FILE_TYPES, required: true },
    originalFileName: { type: String, required: true, trim: true, maxlength: 512 },
    storageKey: { type: String, required: true, trim: true, maxlength: 512 },
    mimeType: { type: String, required: true, trim: true, maxlength: 128 },
    sizeBytes: { type: Number, required: true, min: 1 },
    uploadOrder: { type: Number, required: true, min: 1 },
    pageCount: { type: Number, min: 0 },
    width: { type: Number, min: 1 },
    height: { type: Number, min: 1 },
    processingStatus: {
      type: String,
      enum: CHAPTER_SOURCE_FILE_PROCESSING_STATUSES,
      required: true,
      default: ChapterSourceFileProcessingStatus.PENDING,
    },
    processingError: { type: String, trim: true, maxlength: 2000 },
    uploadedAt: { type: Date, required: true, default: Date.now },
  },
  { _id: false, strict: true }
);

const progressSchema = new Schema<IChapterContentProgress>(
  {
    currentStage: { type: String, trim: true, maxlength: 64 },
    progressPercentage: { type: Number, min: 0, max: 100 },
    totalPages: { type: Number, min: 0 },
    completedPages: { type: Number, min: 0 },
    failedPages: { type: Number, min: 0 },
    errorMessage: { type: String, trim: true, maxlength: 2000 },
    startedAt: { type: Date },
    completedAt: { type: Date },
  },
  { _id: false, strict: true }
);

const chapterContentSchema = new Schema<IChapterContent>(
  {
    bookId: {
      type: Schema.Types.ObjectId,
      ref: MODEL_NAMES.Book,
      required: true,
    },
    bookVersionId: {
      type: Schema.Types.ObjectId,
      ref: MODEL_NAMES.BookVersion,
      required: true,
    },
    chapterId: {
      type: Schema.Types.ObjectId,
      ref: MODEL_NAMES.BookChapter,
      required: true,
    },
    uploadedBy: {
      type: Schema.Types.ObjectId,
      ref: MODEL_NAMES.User,
    },
    sourceFiles: {
      type: [sourceFileSchema],
      default: [],
    },
    processingStatus: {
      type: String,
      enum: CHAPTER_CONTENT_PROCESSING_STATUSES,
      required: true,
      default: ChapterContentProcessingStatus.PENDING,
    },
    processingProgress: {
      type: progressSchema,
    },
    totalPages: { type: Number, required: true, min: 0, default: 0 },
    completedPages: { type: Number, required: true, min: 0, default: 0 },
    failedPages: { type: Number, required: true, min: 0, default: 0 },
    finalPdfStorageKey: { type: String, trim: true, maxlength: 512 },
    finalPdfFileName: { type: String, trim: true, maxlength: 512 },
    previousFinalPdfStorageKey: { type: String, trim: true, maxlength: 512 },
    ocrStorageKey: { type: String, trim: true, maxlength: 512 },
    searchablePdf: { type: Boolean, required: true, default: false },
    lastProcessedAt: { type: Date },
    format: {
      type: String,
      enum: BOOK_FORMATS,
    },
    extractedText: {
      type: String,
      maxlength: 200_000,
    },
    contentStorageKey: {
      type: String,
      trim: true,
      maxlength: 512,
    },
    extractionStatus: {
      type: String,
      enum: Object.values(ChapterContentExtractionStatus),
    },
    wordCount: {
      type: Number,
      min: 0,
    },
    metadata: {
      type: new Schema(
        {
          pageStart: { type: Number, min: 1 },
          pageEnd: { type: Number, min: 1 },
          href: { type: String, trim: true, maxlength: 1024 },
          ocrUsed: { type: Boolean },
        },
        { _id: false, strict: true }
      ),
    },
  },
  {
    timestamps: true,
    collection: 'chapter_contents',
    strict: true,
  }
);

chapterContentSchema.index(
  { chapterId: 1 },
  { unique: true, name: 'chapter_contents_chapterId_unique' }
);
chapterContentSchema.index(
  { bookVersionId: 1 },
  { name: 'chapter_contents_bookVersionId' }
);
chapterContentSchema.index(
  { bookId: 1, processingStatus: 1 },
  { name: 'chapter_contents_bookId_status' }
);
chapterContentSchema.index(
  { 'sourceFiles.sourceFileId': 1 },
  { name: 'chapter_contents_sourceFileId' }
);

export const ChapterContent: Model<IChapterContent> =
  mongoose.models[MODEL_NAMES.ChapterContent] ||
  mongoose.model<IChapterContent>(MODEL_NAMES.ChapterContent, chapterContentSchema);
