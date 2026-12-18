import mongoose, { Schema, type HydratedDocument, type Model, type Types } from 'mongoose';
import {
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
import { richContentSchema, type IRichContent } from './shared-content.schema';
import type { IAnswerConfiguration, IOfficialPyqMeta, IQuestionOption } from './question.model';

/**
 * Immutable snapshot of a question at a given version.
 * Student attempts must reference this version — never silently mutate history.
 */
export interface IQuestionVersion {
  questionId: Types.ObjectId;
  version: number;
  examId?: Types.ObjectId;
  academicLevelId?: Types.ObjectId;
  syllabusId?: Types.ObjectId;
  subjectId: Types.ObjectId;
  chapterId?: Types.ObjectId;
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
  /** Snapshot of private answer key at this version. */
  answerConfiguration?: IAnswerConfiguration;
  marks: number;
  negativeMarks: number;
  difficulty: QuestionDifficulty;
  estimatedTimeSeconds?: number;
  tags: string[];
  cognitiveLevel?: string;
  statusAtVersion: QuestionStatus;
  solutionId?: Types.ObjectId;
  changeReason?: string;
  changedBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

export type QuestionVersionDocument = HydratedDocument<IQuestionVersion>;

const officialMetaSchema = new Schema(
  {
    year: { type: Number, min: 1900, max: 2100 },
    examName: { type: String, trim: true, maxlength: 200 },
    paperCode: { type: String, trim: true, maxlength: 64 },
    setCode: { type: String, trim: true, maxlength: 64 },
    originalSourceReference: { type: String, trim: true, maxlength: 1000 },
    originalQuestionNumber: { type: String, trim: true, maxlength: 64 },
  },
  { _id: false, strict: true }
);

const optionSchema = new Schema(
  {
    id: { type: String, required: true, trim: true, maxlength: 64 },
    content: { type: richContentSchema, required: true },
    displayOrder: { type: Number, required: true, default: 0, min: 0 },
  },
  { _id: false, strict: true }
);

const questionVersionSchema = new Schema<IQuestionVersion>(
  {
    questionId: {
      type: Schema.Types.ObjectId,
      ref: MODEL_NAMES.Question,
      required: true,
    },
    version: { type: Number, required: true, min: 1 },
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
    source: {
      type: new Schema(
        {
          type: { type: String, enum: QUESTION_SOURCE_TYPES, required: true },
          official: { type: officialMetaSchema },
        },
        { _id: false, strict: true }
      ),
      required: true,
    },
    questionType: { type: String, enum: QUESTION_TYPES, required: true },
    content: { type: richContentSchema, required: true },
    options: { type: [optionSchema], default: [] },
    answerConfiguration: { type: Schema.Types.Mixed, select: false },
    marks: { type: Number, required: true, min: 0 },
    negativeMarks: { type: Number, required: true, min: 0, default: 0 },
    difficulty: {
      type: String,
      enum: QUESTION_DIFFICULTIES,
      required: true,
      default: QuestionDifficulty.MEDIUM,
    },
    estimatedTimeSeconds: { type: Number, min: 1 },
    tags: { type: [String], default: [] },
    cognitiveLevel: { type: String },
    statusAtVersion: {
      type: String,
      enum: QUESTION_STATUSES,
      required: true,
      default: QuestionStatus.DRAFT,
    },
    solutionId: { type: Schema.Types.ObjectId, ref: MODEL_NAMES.QuestionSolution },
    changeReason: { type: String, trim: true, maxlength: 2000 },
    changedBy: {
      type: Schema.Types.ObjectId,
      ref: MODEL_NAMES.User,
      required: true,
    },
  },
  {
    timestamps: true,
    collection: 'pyq_question_versions',
    strict: true,
  }
);

questionVersionSchema.index(
  { questionId: 1, version: 1 },
  { unique: true, name: 'pyq_question_versions_questionId_version_unique' }
);
questionVersionSchema.index(
  { questionId: 1, createdAt: -1 },
  { name: 'pyq_question_versions_questionId_createdAt' }
);

export const QuestionVersion: Model<IQuestionVersion> =
  mongoose.models[MODEL_NAMES.QuestionVersion] ||
  mongoose.model<IQuestionVersion>(MODEL_NAMES.QuestionVersion, questionVersionSchema);
