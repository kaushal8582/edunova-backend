import mongoose, { Schema, type HydratedDocument, type Model, type Types } from 'mongoose';
import { MODEL_NAMES } from '../../shared/constants';
import {
  CHAPTER_PAGE_OCR_STATUSES,
  CHAPTER_PAGE_PROCESSING_STATUSES,
  CHAPTER_SOURCE_FILE_TYPES,
  ChapterPageOcrStatus,
  ChapterPageProcessingStatus,
  ChapterSourceFileType,
} from '../../../constants/ebook.constants';

export interface IChapterPage {
  bookId: Types.ObjectId;
  bookVersionId: Types.ObjectId;
  chapterId: Types.ObjectId;
  chapterContentId: Types.ObjectId;
  pageNumber: number;
  sourceFileId: string;
  sourcePageNumber: number;
  sourceType: ChapterSourceFileType;
  imageStorageKey?: string;
  pageWidth?: number;
  pageHeight?: number;
  extractedText?: string;
  ocrStatus: ChapterPageOcrStatus;
  ocrConfidence?: number;
  ocrStorageKey?: string;
  processingStatus: ChapterPageProcessingStatus;
  createdAt: Date;
  updatedAt: Date;
}

export type ChapterPageDocument = HydratedDocument<IChapterPage>;

const chapterPageSchema = new Schema<IChapterPage>(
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
    chapterContentId: {
      type: Schema.Types.ObjectId,
      ref: MODEL_NAMES.ChapterContent,
      required: true,
    },
    pageNumber: {
      type: Number,
      required: true,
      min: 1,
    },
    sourceFileId: {
      type: String,
      required: true,
      trim: true,
      maxlength: 64,
    },
    sourcePageNumber: {
      type: Number,
      required: true,
      min: 1,
    },
    sourceType: {
      type: String,
      enum: CHAPTER_SOURCE_FILE_TYPES,
      required: true,
    },
    imageStorageKey: {
      type: String,
      trim: true,
      maxlength: 512,
    },
    pageWidth: { type: Number, min: 1 },
    pageHeight: { type: Number, min: 1 },
    extractedText: {
      type: String,
      maxlength: 100_000,
    },
    ocrStatus: {
      type: String,
      enum: CHAPTER_PAGE_OCR_STATUSES,
      required: true,
      default: ChapterPageOcrStatus.PENDING,
    },
    ocrConfidence: {
      type: Number,
      min: 0,
      max: 100,
    },
    ocrStorageKey: {
      type: String,
      trim: true,
      maxlength: 512,
    },
    processingStatus: {
      type: String,
      enum: CHAPTER_PAGE_PROCESSING_STATUSES,
      required: true,
      default: ChapterPageProcessingStatus.PENDING,
    },
  },
  {
    timestamps: true,
    collection: 'chapter_pages',
    strict: true,
  }
);

// Idempotent retries: one page per content + source + source page.
chapterPageSchema.index(
  { chapterContentId: 1, sourceFileId: 1, sourcePageNumber: 1 },
  { unique: true, name: 'chapter_pages_content_source_page_unique' }
);
// Contiguous pageNumber uniqueness is enforced after regeneration in the service.
chapterPageSchema.index(
  { chapterId: 1, pageNumber: 1 },
  { name: 'chapter_pages_chapter_pageNumber' }
);
chapterPageSchema.index(
  { bookVersionId: 1, chapterId: 1 },
  { name: 'chapter_pages_version_chapter' }
);

export const ChapterPage: Model<IChapterPage> =
  mongoose.models[MODEL_NAMES.ChapterPage] ||
  mongoose.model<IChapterPage>(MODEL_NAMES.ChapterPage, chapterPageSchema);
