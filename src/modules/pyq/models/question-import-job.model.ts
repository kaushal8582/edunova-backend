import mongoose, { Schema, type HydratedDocument, type Model, type Types } from 'mongoose';
import {
  QUESTION_IMPORT_FILE_STATUSES,
  QUESTION_IMPORT_FILE_TYPES,
  QUESTION_IMPORT_JOB_STATUSES,
  QUESTION_IMPORT_JOB_TYPES,
  QUESTION_IMPORT_PAGE_STATUSES,
  QuestionImportFileStatus,
  QuestionImportFileType,
  QuestionImportJobStatus,
  QuestionImportJobType,
  QuestionImportPageStatus,
} from '../../../constants/pyq.constants';
import { MODEL_NAMES } from '../../shared/constants';

export interface IQuestionImportUploadedFile {
  fileId: string;
  type: QuestionImportFileType;
  originalFileName: string;
  storageKey: string;
  mimeType: string;
  sizeBytes: number;
  uploadOrder: number;
  status: QuestionImportFileStatus;
  pageCount?: number;
  errorMessage?: string;
  uploadedAt?: Date;
  processedAt?: Date;
}

export interface IQuestionImportPageResult {
  fileId: string;
  pageNumber: number;
  status: QuestionImportPageStatus;
  extractedText?: string;
  ocrConfidence?: number;
  ocrProvider?: string;
  errorMessage?: string;
  processedAt?: Date;
}

export interface IQuestionImportError {
  code: string;
  message: string;
  fileId?: string;
  pageNumber?: number;
  at: Date;
}

/**
 * Tracks a PDF/image import for a question paper.
 * Extracted questions are separate Question docs (source=IMPORTED) linked via extractedQuestionIds.
 */
export interface IQuestionImportJob {
  examId: Types.ObjectId;
  subjectId: Types.ObjectId;
  paperId: Types.ObjectId;
  academicLevelId?: Types.ObjectId;
  syllabusId?: Types.ObjectId;
  jobType: QuestionImportJobType;
  status: QuestionImportJobStatus;
  progress: number;
  totalPages: number;
  processedPages: number;
  failedPages: number;
  uploadedFiles: IQuestionImportUploadedFile[];
  pageResults: IQuestionImportPageResult[];
  extractedQuestionIds: Types.ObjectId[];
  /** Named errorLog — Mongoose reserves schema path `errors`. */
  errorLog: IQuestionImportError[];
  workerJobId?: string;
  idempotencyKey?: string;
  createdBy: Types.ObjectId;
  completedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export type QuestionImportJobDocument = HydratedDocument<IQuestionImportJob>;

const uploadedFileSchema = new Schema<IQuestionImportUploadedFile>(
  {
    fileId: { type: String, required: true, trim: true, maxlength: 64 },
    type: { type: String, enum: QUESTION_IMPORT_FILE_TYPES, required: true },
    originalFileName: { type: String, required: true, trim: true, maxlength: 500 },
    storageKey: { type: String, required: true, trim: true, maxlength: 512 },
    mimeType: { type: String, required: true, trim: true, maxlength: 128 },
    sizeBytes: { type: Number, required: true, min: 0 },
    uploadOrder: { type: Number, required: true, min: 0 },
    status: {
      type: String,
      enum: QUESTION_IMPORT_FILE_STATUSES,
      required: true,
      default: QuestionImportFileStatus.PENDING,
    },
    pageCount: { type: Number, min: 0 },
    errorMessage: { type: String, maxlength: 2000 },
    uploadedAt: { type: Date },
    processedAt: { type: Date },
  },
  { _id: false, strict: true }
);

const pageResultSchema = new Schema<IQuestionImportPageResult>(
  {
    fileId: { type: String, required: true, trim: true, maxlength: 64 },
    pageNumber: { type: Number, required: true, min: 1 },
    status: {
      type: String,
      enum: QUESTION_IMPORT_PAGE_STATUSES,
      required: true,
      default: QuestionImportPageStatus.PENDING,
    },
    extractedText: { type: String, maxlength: 200_000 },
    ocrConfidence: { type: Number, min: 0, max: 100 },
    ocrProvider: { type: String, maxlength: 64 },
    errorMessage: { type: String, maxlength: 2000 },
    processedAt: { type: Date },
  },
  { _id: false, strict: true }
);

const importErrorSchema = new Schema<IQuestionImportError>(
  {
    code: { type: String, required: true, maxlength: 64 },
    message: { type: String, required: true, maxlength: 2000 },
    fileId: { type: String, maxlength: 64 },
    pageNumber: { type: Number, min: 1 },
    at: { type: Date, required: true, default: Date.now },
  },
  { _id: false, strict: true }
);

const questionImportJobSchema = new Schema<IQuestionImportJob>(
  {
    examId: { type: Schema.Types.ObjectId, ref: MODEL_NAMES.Exam, required: true },
    subjectId: { type: Schema.Types.ObjectId, ref: MODEL_NAMES.PyqSubject, required: true },
    paperId: {
      type: Schema.Types.ObjectId,
      ref: MODEL_NAMES.QuestionPaper,
      required: true,
    },
    academicLevelId: { type: Schema.Types.ObjectId, ref: MODEL_NAMES.AcademicLevel },
    syllabusId: { type: Schema.Types.ObjectId, ref: MODEL_NAMES.Syllabus },
    jobType: {
      type: String,
      enum: QUESTION_IMPORT_JOB_TYPES,
      required: true,
      default: QuestionImportJobType.PDF,
    },
    status: {
      type: String,
      enum: QUESTION_IMPORT_JOB_STATUSES,
      required: true,
      default: QuestionImportJobStatus.PENDING_UPLOAD,
    },
    progress: { type: Number, required: true, min: 0, max: 100, default: 0 },
    totalPages: { type: Number, required: true, min: 0, default: 0 },
    processedPages: { type: Number, required: true, min: 0, default: 0 },
    failedPages: { type: Number, required: true, min: 0, default: 0 },
    uploadedFiles: { type: [uploadedFileSchema], default: [] },
    pageResults: { type: [pageResultSchema], default: [] },
    extractedQuestionIds: {
      type: [{ type: Schema.Types.ObjectId, ref: MODEL_NAMES.Question }],
      default: [],
    },
    errorLog: { type: [importErrorSchema], default: [] },
    workerJobId: { type: String, trim: true, maxlength: 128 },
    idempotencyKey: { type: String, trim: true, maxlength: 128 },
    createdBy: { type: Schema.Types.ObjectId, ref: MODEL_NAMES.User, required: true },
    completedAt: { type: Date },
  },
  {
    timestamps: true,
    collection: 'pyq_question_import_jobs',
    strict: true,
  }
);

questionImportJobSchema.index({ paperId: 1, createdAt: -1 }, { name: 'pyq_import_paper_createdAt' });
questionImportJobSchema.index({ status: 1, updatedAt: -1 }, { name: 'pyq_import_status_updatedAt' });
questionImportJobSchema.index({ createdBy: 1, createdAt: -1 }, { name: 'pyq_import_createdBy' });
questionImportJobSchema.index(
  { idempotencyKey: 1 },
  {
    unique: true,
    partialFilterExpression: { idempotencyKey: { $type: 'string' } },
    name: 'pyq_import_idempotencyKey_unique',
  }
);

export const QuestionImportJob: Model<IQuestionImportJob> =
  mongoose.models[MODEL_NAMES.QuestionImportJob] ||
  mongoose.model<IQuestionImportJob>(MODEL_NAMES.QuestionImportJob, questionImportJobSchema);
