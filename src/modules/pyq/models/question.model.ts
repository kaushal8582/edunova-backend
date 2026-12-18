import mongoose, { Schema, type HydratedDocument, type Model, type Types } from 'mongoose';
import {
  COGNITIVE_LEVELS,
  QUESTION_DIFFICULTIES,
  QUESTION_SOURCE_TYPES,
  QUESTION_STATUSES,
  QUESTION_TYPES,
  QuestionDifficulty,
  QuestionSourceType,
  QuestionStatus,
  QuestionType,
} from '../../../constants/pyq.constants';
import { MODEL_NAMES } from '../../shared/constants';
import {
  richContentSchema,
  type IRichContent,
} from './shared-content.schema';

/**
 * Official PYQ provenance. Only allowed when source.type === OFFICIAL_PYQ.
 * Never set for AI_GENERATED questions.
 */
export interface IOfficialPyqMeta {
  year: number;
  examName: string;
  paperCode?: string;
  setCode?: string;
  originalSourceReference?: string;
  originalQuestionNumber?: string;
}

export interface IQuestionOption {
  id: string;
  content: IRichContent;
  displayOrder: number;
}

/**
 * Private grading configuration. Shape depends on questionType.
 * Validated with Zod in services (Stage 3); stored as Mixed for flexibility.
 * Never expose via public/viewer serializers.
 */
export type IAnswerConfiguration = Record<string, unknown>;

export interface IQuestion {
  examId?: Types.ObjectId;
  academicLevelId?: Types.ObjectId;
  syllabusId?: Types.ObjectId;
  subjectId: Types.ObjectId;
  chapterId?: Types.ObjectId;
  /** A question may map to multiple topics. */
  topicIds: Types.ObjectId[];
  paperId?: Types.ObjectId;
  sectionId?: Types.ObjectId;
  questionNumber?: string;
  source: {
    type: QuestionSourceType;
    official?: IOfficialPyqMeta;
  };
  questionType: QuestionType;
  content: IRichContent;
  options: IQuestionOption[];
  /**
   * Private. Use QuestionSolution for explanations; this holds machine-gradable keys.
   * select: false — excluded from queries unless explicitly selected.
   */
  answerConfiguration?: IAnswerConfiguration;
  marks: number;
  negativeMarks: number;
  difficulty: QuestionDifficulty;
  estimatedTimeSeconds?: number;
  tags: string[];
  cognitiveLevel?: string;
  status: QuestionStatus;
  /** Pointer to active published/approved version snapshot. */
  currentVersion?: number;
  createdBy: Types.ObjectId;
  updatedBy?: Types.ObjectId;
  approvedBy?: Types.ObjectId;
  publishedAt?: Date;
  rejectionReason?: string;
  createdAt: Date;
  updatedAt: Date;
}

export type QuestionDocument = HydratedDocument<IQuestion>;

const officialPyqMetaSchema = new Schema<IOfficialPyqMeta>(
  {
    year: { type: Number, required: true, min: 1900, max: 2100 },
    examName: { type: String, required: true, trim: true, maxlength: 200 },
    paperCode: { type: String, trim: true, maxlength: 64 },
    setCode: { type: String, trim: true, maxlength: 64 },
    originalSourceReference: { type: String, trim: true, maxlength: 1000 },
    originalQuestionNumber: { type: String, trim: true, maxlength: 64 },
  },
  { _id: false, strict: true }
);

const questionOptionSchema = new Schema<IQuestionOption>(
  {
    id: { type: String, required: true, trim: true, maxlength: 64 },
    content: { type: richContentSchema, required: true },
    displayOrder: { type: Number, required: true, default: 0, min: 0 },
  },
  { _id: false, strict: true }
);

const questionSourceSchema = new Schema(
  {
    type: {
      type: String,
      enum: QUESTION_SOURCE_TYPES,
      required: true,
      default: QuestionSourceType.ADMIN_CREATED,
    },
    official: { type: officialPyqMetaSchema },
  },
  { _id: false, strict: true }
);

const questionSchema = new Schema<IQuestion>(
  {
    examId: { type: Schema.Types.ObjectId, ref: MODEL_NAMES.Exam },
    academicLevelId: { type: Schema.Types.ObjectId, ref: MODEL_NAMES.AcademicLevel },
    syllabusId: { type: Schema.Types.ObjectId, ref: MODEL_NAMES.Syllabus },
    subjectId: {
      type: Schema.Types.ObjectId,
      ref: MODEL_NAMES.PyqSubject,
      required: true,
    },
    chapterId: { type: Schema.Types.ObjectId, ref: MODEL_NAMES.PyqChapter },
    topicIds: {
      type: [{ type: Schema.Types.ObjectId, ref: MODEL_NAMES.PyqTopic }],
      default: [],
    },
    paperId: { type: Schema.Types.ObjectId, ref: MODEL_NAMES.QuestionPaper },
    sectionId: { type: Schema.Types.ObjectId, ref: MODEL_NAMES.QuestionSection },
    questionNumber: { type: String, trim: true, maxlength: 64 },
    source: { type: questionSourceSchema, required: true },
    questionType: {
      type: String,
      enum: QUESTION_TYPES,
      required: true,
    },
    content: { type: richContentSchema, required: true },
    options: { type: [questionOptionSchema], default: [] },
    answerConfiguration: {
      type: Schema.Types.Mixed,
      select: false,
    },
    marks: { type: Number, required: true, min: 0, default: 1 },
    negativeMarks: { type: Number, required: true, min: 0, default: 0 },
    difficulty: {
      type: String,
      enum: QUESTION_DIFFICULTIES,
      required: true,
      default: QuestionDifficulty.MEDIUM,
    },
    estimatedTimeSeconds: { type: Number, min: 1 },
    tags: { type: [String], default: [] },
    cognitiveLevel: { type: String, enum: COGNITIVE_LEVELS },
    status: {
      type: String,
      enum: QUESTION_STATUSES,
      required: true,
      default: QuestionStatus.DRAFT,
    },
    currentVersion: { type: Number, min: 1, default: 1 },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: MODEL_NAMES.User,
      required: true,
    },
    updatedBy: { type: Schema.Types.ObjectId, ref: MODEL_NAMES.User },
    approvedBy: { type: Schema.Types.ObjectId, ref: MODEL_NAMES.User },
    publishedAt: { type: Date },
    rejectionReason: { type: String, trim: true, maxlength: 2000 },
  },
  {
    timestamps: true,
    collection: 'pyq_questions',
    strict: true,
  }
);

questionSchema.pre('validate', function validateSourceRules() {
  const source = this.source as IQuestion['source'] | undefined;
  if (!source) return;

  if (source.type === QuestionSourceType.OFFICIAL_PYQ) {
    if (!source.official) {
      this.invalidate('source.official', 'Official PYQ requires provenance metadata');
    }
  } else if (source.official) {
    this.invalidate(
      'source.official',
      'Official metadata is only allowed when source.type is OFFICIAL_PYQ'
    );
  }

  if (source.type === QuestionSourceType.AI_GENERATED && source.official) {
    this.invalidate('source', 'AI-generated questions cannot be labelled as official PYQ');
  }
});

questionSchema.index(
  { subjectId: 1, status: 1, difficulty: 1 },
  { name: 'pyq_questions_subject_status_difficulty' }
);
questionSchema.index(
  { chapterId: 1, status: 1 },
  { name: 'pyq_questions_chapter_status' }
);
/** Practice chapter/custom pools filter published by chapter + difficulty. */
questionSchema.index(
  { status: 1, chapterId: 1, difficulty: 1 },
  { name: 'pyq_questions_status_chapter_difficulty' }
);
questionSchema.index({ topicIds: 1, status: 1 }, { name: 'pyq_questions_topicIds_status' });
questionSchema.index(
  { paperId: 1, sectionId: 1, questionNumber: 1 },
  { name: 'pyq_questions_paper_section_number' }
);
questionSchema.index(
  { examId: 1, 'source.type': 1, 'source.official.year': -1 },
  { name: 'pyq_questions_exam_source_year' }
);
questionSchema.index({ status: 1, publishedAt: -1 }, { name: 'pyq_questions_status_publishedAt' });
questionSchema.index({ tags: 1 }, { name: 'pyq_questions_tags' });
questionSchema.index({ createdBy: 1, createdAt: -1 }, { name: 'pyq_questions_createdBy' });
questionSchema.index(
  { questionType: 1, status: 1 },
  { name: 'pyq_questions_type_status' }
);

export const Question: Model<IQuestion> =
  mongoose.models[MODEL_NAMES.Question] ||
  mongoose.model<IQuestion>(MODEL_NAMES.Question, questionSchema);
