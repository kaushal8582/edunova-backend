import mongoose, { Schema, type HydratedDocument, type Model, type Types } from 'mongoose';
import {
  PRACTICE_MODES,
  PRACTICE_TEST_TYPES,
  PracticeMode,
  PracticeTestType,
  TEST_ATTEMPT_STATUSES,
  TestAttemptStatus,
} from '../../../constants/pyq.constants';
import { MODEL_NAMES } from '../../shared/constants';

/**
 * Frozen reference to a question at attempt start.
 * Student attempts always grade against this exact version.
 */
export interface ITestQuestionReference {
  questionId: Types.ObjectId;
  questionVersion: number;
  displayOrder: number;
  marks: number;
  negativeMarks: number;
  sectionId?: Types.ObjectId;
}

export interface ITestAttempt {
  userId: Types.ObjectId;
  testType: PracticeTestType;
  mode: PracticeMode;
  examId?: Types.ObjectId;
  subjectId?: Types.ObjectId;
  chapterId?: Types.ObjectId;
  topicIds: Types.ObjectId[];
  paperId?: Types.ObjectId;
  questionReferences: ITestQuestionReference[];
  status: TestAttemptStatus;
  startedAt: Date;
  submittedAt?: Date;
  expiresAt?: Date;
  durationSeconds?: number;
  totalMarks: number;
  obtainedMarks: number;
  correctCount: number;
  incorrectCount: number;
  unansweredCount: number;
  accuracy: number;
  /** Prevents double-submit races. */
  submissionToken?: string;
  /** Idempotent analytics: stats applied at most once per attempt. */
  statsApplied: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export type TestAttemptDocument = HydratedDocument<ITestAttempt>;

const questionRefSchema = new Schema<ITestQuestionReference>(
  {
    questionId: {
      type: Schema.Types.ObjectId,
      ref: MODEL_NAMES.Question,
      required: true,
    },
    questionVersion: { type: Number, required: true, min: 1 },
    displayOrder: { type: Number, required: true, min: 0 },
    marks: { type: Number, required: true, min: 0 },
    negativeMarks: { type: Number, required: true, min: 0, default: 0 },
    sectionId: { type: Schema.Types.ObjectId, ref: MODEL_NAMES.QuestionSection },
  },
  { _id: false, strict: true }
);

const testAttemptSchema = new Schema<ITestAttempt>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: MODEL_NAMES.User,
      required: true,
    },
    testType: {
      type: String,
      enum: PRACTICE_TEST_TYPES,
      required: true,
    },
    mode: {
      type: String,
      enum: PRACTICE_MODES,
      required: true,
      default: PracticeMode.EXAM,
    },
    examId: { type: Schema.Types.ObjectId, ref: MODEL_NAMES.Exam },
    subjectId: { type: Schema.Types.ObjectId, ref: MODEL_NAMES.PyqSubject },
    chapterId: { type: Schema.Types.ObjectId, ref: MODEL_NAMES.PyqChapter },
    topicIds: {
      type: [{ type: Schema.Types.ObjectId, ref: MODEL_NAMES.PyqTopic }],
      default: [],
    },
    paperId: { type: Schema.Types.ObjectId, ref: MODEL_NAMES.QuestionPaper },
    questionReferences: { type: [questionRefSchema], default: [] },
    status: {
      type: String,
      enum: TEST_ATTEMPT_STATUSES,
      required: true,
      default: TestAttemptStatus.IN_PROGRESS,
    },
    startedAt: { type: Date, required: true, default: Date.now },
    submittedAt: { type: Date },
    expiresAt: { type: Date },
    durationSeconds: { type: Number, min: 1 },
    totalMarks: { type: Number, required: true, min: 0, default: 0 },
    obtainedMarks: { type: Number, required: true, default: 0 },
    correctCount: { type: Number, required: true, default: 0, min: 0 },
    incorrectCount: { type: Number, required: true, default: 0, min: 0 },
    unansweredCount: { type: Number, required: true, default: 0, min: 0 },
    accuracy: { type: Number, required: true, default: 0, min: 0, max: 100 },
    submissionToken: { type: String, select: false, maxlength: 128 },
    statsApplied: { type: Boolean, required: true, default: false },
  },
  {
    timestamps: true,
    collection: 'pyq_test_attempts',
    strict: true,
  }
);

testAttemptSchema.index(
  { userId: 1, status: 1, updatedAt: -1 },
  { name: 'pyq_attempts_user_status_updatedAt' }
);
testAttemptSchema.index({ userId: 1, paperId: 1, createdAt: -1 }, { name: 'pyq_attempts_user_paper' });
testAttemptSchema.index({ expiresAt: 1, status: 1 }, { name: 'pyq_attempts_expires_status' });

export const TestAttempt: Model<ITestAttempt> =
  mongoose.models[MODEL_NAMES.TestAttempt] ||
  mongoose.model<ITestAttempt>(MODEL_NAMES.TestAttempt, testAttemptSchema);
