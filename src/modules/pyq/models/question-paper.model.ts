import mongoose, { Schema, type HydratedDocument, type Model, type Types } from 'mongoose';
import {
  QUESTION_PAPER_SOURCES,
  QUESTION_PAPER_STATUSES,
  QuestionPaperSource,
  QuestionPaperStatus,
} from '../../../constants/pyq.constants';
import { MODEL_NAMES } from '../../shared/constants';

export interface IOriginalPaperFile {
  storageProvider: string;
  fileKey: string;
  originalFileName: string;
  mimeType: string;
  fileSize: number;
  pageCount?: number;
}

/**
 * Previous Year Question Paper (PDF-first upgraded model; preserves legacy fields).
 * University-wide papers have institutionId = null; college-internal papers set institutionId.
 */
export interface IQuestionPaper {
  // Legacy references (preserved for backward compatibility / migration)
  examId?: Types.ObjectId;
  syllabusId?: Types.ObjectId;

  // Upgraded PYQ v2 academic structure references
  educationCategoryId?: Types.ObjectId;
  authorityId?: Types.ObjectId;
  institutionId?: Types.ObjectId | null;
  programId?: Types.ObjectId;
  academicLevelId?: Types.ObjectId;
  academicSessionId?: Types.ObjectId;
  subjectId?: Types.ObjectId;
  stream?: string;

  title: string;
  description?: string;
  /** Canonical PYQ paper year (synced with legacy `year`). */
  paperYear?: number;
  year?: number;
  examType?: string;
  examSession?: string;
  examStage?: string;
  examDate?: Date;
  paperCode?: string;
  setCode?: string;
  shift?: string;
  language: string;
  totalMarks?: number;
  durationMinutes?: number;
  instructions?: string;
  source: QuestionPaperSource;
  sourceReference?: string;
  sourceDocumentStorageKey?: string;
  /** Original uploaded PDF metadata stored in private R2/S3/local object storage. */
  originalFile?: IOriginalPaperFile;
  /** Flagged by migration when legacy record lacks full v2 structure or PDF. */
  needsAdminReview?: boolean;

  /** Extensible fields for future question-level features (unused in PDF-only release). */
  sectionIds: Types.ObjectId[];
  questionIds: Types.ObjectId[];

  status: QuestionPaperStatus;
  createdBy: Types.ObjectId;
  uploadedBy?: Types.ObjectId;
  updatedBy?: Types.ObjectId;
  approvedBy?: Types.ObjectId;
  publishedBy?: Types.ObjectId;
  publishedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export type QuestionPaperDocument = HydratedDocument<IQuestionPaper>;

const originalPaperFileSchema = new Schema<IOriginalPaperFile>(
  {
    storageProvider: { type: String, required: true, trim: true, maxlength: 32 },
    fileKey: { type: String, required: true, trim: true, maxlength: 512 },
    originalFileName: { type: String, required: true, trim: true, maxlength: 260 },
    mimeType: { type: String, required: true, trim: true, maxlength: 128 },
    fileSize: { type: Number, required: true, min: 1 },
    pageCount: { type: Number, min: 1 },
  },
  { _id: false, strict: true }
);

const questionPaperSchema = new Schema<IQuestionPaper>(
  {
    examId: {
      type: Schema.Types.ObjectId,
      ref: MODEL_NAMES.Exam,
    },
    educationCategoryId: {
      type: Schema.Types.ObjectId,
      ref: MODEL_NAMES.EducationCategory,
    },
    authorityId: {
      type: Schema.Types.ObjectId,
      ref: MODEL_NAMES.ExamAuthority,
    },
    institutionId: {
      type: Schema.Types.ObjectId,
      ref: MODEL_NAMES.Institution,
      default: null,
    },
    programId: {
      type: Schema.Types.ObjectId,
      ref: MODEL_NAMES.Program,
    },
    academicLevelId: {
      type: Schema.Types.ObjectId,
      ref: MODEL_NAMES.AcademicLevel,
    },
    academicSessionId: {
      type: Schema.Types.ObjectId,
      ref: MODEL_NAMES.AcademicSession,
    },
    syllabusId: {
      type: Schema.Types.ObjectId,
      ref: MODEL_NAMES.Syllabus,
    },
    subjectId: {
      type: Schema.Types.ObjectId,
      ref: MODEL_NAMES.PyqSubject,
    },
    stream: { type: String, trim: true, maxlength: 80 },
    title: { type: String, required: true, trim: true, maxlength: 500 },
    description: { type: String, trim: true, maxlength: 10_000 },
    paperYear: { type: Number, min: 1900, max: 2100 },
    year: { type: Number, min: 1900, max: 2100 },
    examType: { type: String, trim: true, maxlength: 120 },
    examSession: { type: String, trim: true, maxlength: 120 },
    examStage: { type: String, trim: true, maxlength: 120 },
    examDate: { type: Date },
    paperCode: { type: String, trim: true, maxlength: 64 },
    setCode: { type: String, trim: true, maxlength: 64 },
    shift: { type: String, trim: true, maxlength: 64 },
    language: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 16,
      default: 'en',
    },
    totalMarks: { type: Number, min: 0 },
    durationMinutes: { type: Number, min: 1 },
    instructions: { type: String, trim: true, maxlength: 20_000 },
    source: {
      type: String,
      enum: QUESTION_PAPER_SOURCES,
      required: true,
      default: QuestionPaperSource.OFFICIAL,
    },
    sourceReference: { type: String, trim: true, maxlength: 1000 },
    sourceDocumentStorageKey: { type: String, trim: true, maxlength: 512 },
    originalFile: { type: originalPaperFileSchema },
    needsAdminReview: { type: Boolean, default: false },
    sectionIds: {
      type: [{ type: Schema.Types.ObjectId, ref: MODEL_NAMES.QuestionSection }],
      default: [],
    },
    questionIds: {
      type: [{ type: Schema.Types.ObjectId, ref: MODEL_NAMES.Question }],
      default: [],
    },
    status: {
      type: String,
      enum: QUESTION_PAPER_STATUSES,
      required: true,
      default: QuestionPaperStatus.DRAFT,
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: MODEL_NAMES.User,
      required: true,
    },
    uploadedBy: {
      type: Schema.Types.ObjectId,
      ref: MODEL_NAMES.User,
    },
    updatedBy: {
      type: Schema.Types.ObjectId,
      ref: MODEL_NAMES.User,
    },
    approvedBy: {
      type: Schema.Types.ObjectId,
      ref: MODEL_NAMES.User,
    },
    publishedBy: {
      type: Schema.Types.ObjectId,
      ref: MODEL_NAMES.User,
    },
    publishedAt: { type: Date },
  },
  {
    timestamps: true,
    collection: 'pyq_question_papers',
    strict: true,
  }
);

// Legacy indexes
questionPaperSchema.index(
  { examId: 1, subjectId: 1, year: -1, status: 1 },
  { name: 'pyq_papers_exam_subject_year_status' }
);
questionPaperSchema.index(
  { examId: 1, year: 1, paperCode: 1, setCode: 1, shift: 1, language: 1 },
  { name: 'pyq_papers_variant_lookup' }
);
questionPaperSchema.index({ status: 1, publishedAt: -1 }, { name: 'pyq_papers_status_publishedAt' });
questionPaperSchema.index({ createdBy: 1, createdAt: -1 }, { name: 'pyq_papers_createdBy' });

// Upgraded PYQ v2 browsing & isolation compound indexes
questionPaperSchema.index(
  { status: 1, educationCategoryId: 1, authorityId: 1, academicLevelId: 1, subjectId: 1, paperYear: -1 },
  { name: 'pyq_papers_v2_school_browse' }
);
questionPaperSchema.index(
  { status: 1, educationCategoryId: 1, authorityId: 1, programId: 1, academicLevelId: 1, subjectId: 1, paperYear: -1 },
  { name: 'pyq_papers_v2_college_browse' }
);
questionPaperSchema.index(
  { status: 1, educationCategoryId: 1, authorityId: 1, paperYear: -1 },
  { name: 'pyq_papers_v2_competitive_browse' }
);
questionPaperSchema.index(
  { status: 1, institutionId: 1, authorityId: 1, paperYear: -1 },
  { name: 'pyq_papers_v2_institution_scope' }
);
questionPaperSchema.index(
  { academicSessionId: 1, status: 1 },
  { name: 'pyq_papers_v2_session_status' }
);

export const QuestionPaper: Model<IQuestionPaper> =
  mongoose.models[MODEL_NAMES.QuestionPaper] ||
  mongoose.model<IQuestionPaper>(MODEL_NAMES.QuestionPaper, questionPaperSchema);
