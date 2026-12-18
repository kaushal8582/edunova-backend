import { Schema, model, type Document, type Model, type Types } from 'mongoose';
import {
  ANSWER_REVIEW_POLICIES,
  AnswerReviewPolicy,
  EXPLANATION_VISIBILITIES,
  ExplanationVisibility,
  QUIZ_DIFFICULTIES,
  QUIZ_LANGUAGES,
  QUIZ_SET_STATUSES,
  QuizDifficulty,
  QuizLanguage,
  QuizSetStatus,
  RESULT_VISIBILITIES,
  ResultVisibility,
} from '../../../constants/quiz.constants';

export interface IQuizSet extends Document {
  title: string;
  description?: string;
  instructions?: string;
  educationCategoryId: Types.ObjectId;
  authorityId: Types.ObjectId;
  institutionId?: Types.ObjectId | null;
  programId?: Types.ObjectId | null;
  academicLevelId?: Types.ObjectId | null;
  academicSessionId?: Types.ObjectId | null;
  /** Primary subject (optional). Null when unset or Mixed with no specific subjects. */
  subjectId?: Types.ObjectId | null;
  /** Optional list of specific subjects; empty when Mixed without picking subjects. */
  subjectIds: Types.ObjectId[];
  /** True when the set is a mixed multi-topic quiz (subjects optional). */
  isMixedSubjects: boolean;
  chapterId?: Types.ObjectId | null;
  difficulty: QuizDifficulty;

  // Test configuration
  totalQuestions: number;
  totalMarks: number;
  passingMarks: number;
  positiveMarks: number;
  negativeMarkingEnabled: boolean;
  negativeMarks: number;
  maxAttempts: number;
  allowQuestionNavigation: boolean;
  allowMarkForReview: boolean;
  allowAnswerReview: boolean;
  resultVisibility: ResultVisibility;
  answerReviewPolicy: AnswerReviewPolicy;
  explanationVisibility: ExplanationVisibility;
  defaultLanguage: QuizLanguage;
  requireBothLanguages: boolean;

  // Fixed-window availability scheduling (UTC)
  startAt: Date;
  endAt: Date;
  timezone: string;
  scheduleVersion: number;

  // Publication & lifecycle
  status: QuizSetStatus;
  createdBy: Types.ObjectId;
  updatedBy?: Types.ObjectId | null;
  publishedBy?: Types.ObjectId | null;
  publishedAt?: Date | null;
  archivedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const quizSetSchema = new Schema<IQuizSet>(
  {
    title: { type: String, required: true, trim: true, maxlength: 240 },
    description: { type: String, trim: true, maxlength: 2000 },
    instructions: { type: String, trim: true, maxlength: 4000 },
    educationCategoryId: {
      type: Schema.Types.ObjectId,
      ref: 'EducationCategory',
      required: true,
    },
    authorityId: {
      type: Schema.Types.ObjectId,
      ref: 'ExamAuthority',
      required: true,
    },
    institutionId: {
      type: Schema.Types.ObjectId,
      ref: 'Institution',
      default: null,
    },
    programId: {
      type: Schema.Types.ObjectId,
      ref: 'Program',
      default: null,
    },
    academicLevelId: {
      type: Schema.Types.ObjectId,
      ref: 'AcademicLevel',
      default: null,
    },
    academicSessionId: {
      type: Schema.Types.ObjectId,
      ref: 'AcademicSession',
      default: null,
    },
    subjectId: {
      type: Schema.Types.ObjectId,
      ref: 'PyqSubject',
      default: null,
    },
    subjectIds: {
      type: [{ type: Schema.Types.ObjectId, ref: 'PyqSubject' }],
      default: [],
    },
    isMixedSubjects: { type: Boolean, default: false },
    chapterId: {
      type: Schema.Types.ObjectId,
      ref: 'PyqChapter',
      default: null,
    },
    difficulty: {
      type: String,
      enum: QUIZ_DIFFICULTIES,
      default: QuizDifficulty.MIXED,
    },

    totalQuestions: { type: Number, default: 0, min: 0 },
    totalMarks: { type: Number, default: 0, min: 0 },
    passingMarks: { type: Number, default: 0, min: 0 },
    positiveMarks: { type: Number, default: 1, min: 0 },
    negativeMarkingEnabled: { type: Boolean, default: false },
    negativeMarks: { type: Number, default: 0, min: 0 },
    maxAttempts: { type: Number, default: 1, min: 1, max: 50 },
    allowQuestionNavigation: { type: Boolean, default: true },
    allowMarkForReview: { type: Boolean, default: true },
    allowAnswerReview: { type: Boolean, default: true },
    resultVisibility: {
      type: String,
      enum: RESULT_VISIBILITIES,
      default: ResultVisibility.IMMEDIATE,
    },
    answerReviewPolicy: {
      type: String,
      enum: ANSWER_REVIEW_POLICIES,
      default: AnswerReviewPolicy.AFTER_SUBMIT,
    },
    explanationVisibility: {
      type: String,
      enum: EXPLANATION_VISIBILITIES,
      default: ExplanationVisibility.AFTER_SUBMIT,
    },
    defaultLanguage: {
      type: String,
      enum: QUIZ_LANGUAGES,
      default: QuizLanguage.EN,
    },
    requireBothLanguages: { type: Boolean, default: false },

    startAt: { type: Date, required: true },
    endAt: { type: Date, required: true },
    timezone: { type: String, default: 'Asia/Kolkata', trim: true, maxlength: 64 },
    scheduleVersion: { type: Number, default: 1, min: 1 },

    status: {
      type: String,
      enum: QUIZ_SET_STATUSES,
      default: QuizSetStatus.DRAFT,
    },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    publishedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    publishedAt: { type: Date, default: null },
    archivedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

quizSetSchema.index({ status: 1, startAt: 1, endAt: 1 });
quizSetSchema.index({ educationCategoryId: 1, authorityId: 1, subjectId: 1, status: 1 });
quizSetSchema.index({ subjectId: 1, status: 1 });
quizSetSchema.index({ subjectIds: 1, status: 1 });
quizSetSchema.index({ academicLevelId: 1, status: 1 });
quizSetSchema.index({ programId: 1, status: 1 });
quizSetSchema.index({ institutionId: 1, status: 1 });
quizSetSchema.index({ createdAt: -1 });

export const QuizSet: Model<IQuizSet> = model<IQuizSet>('QuizSet', quizSetSchema);
