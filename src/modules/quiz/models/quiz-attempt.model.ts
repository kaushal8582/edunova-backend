import { Schema, model, type Document, type Model, type Types } from 'mongoose';
import {
  QUIZ_ATTEMPT_STATUSES,
  QUIZ_LANGUAGES,
  QuizAttemptStatus,
  QuizLanguage,
} from '../../../constants/quiz.constants';

export interface IQuizAttempt extends Document {
  quizSetId: Types.ObjectId;
  studentId: Types.ObjectId;
  attemptNumber: number;
  status: QuizAttemptStatus;
  startedAt: Date;
  /** Always equals QuizSet.endAt — fixed server-side deadline, never extended. */
  deadlineAt: Date;
  submittedAt?: Date | null;
  selectedLanguage: QuizLanguage;
  lastActivityAt: Date;

  // Server-authoritative active question tracking (prevents overlapping sessions)
  currentQuestionId?: Types.ObjectId | null;
  currentQuestionOpenedAt?: Date | null;
  currentQuestionLastHeartbeatAt?: Date | null;

  /** Bounded rolling buffer of recent event IDs to deduplicate retries/duplicates. */
  processedEventIds: string[];

  totalTimeSpentMs: number;
  score: number;
  totalMarks: number;
  correctCount: number;
  incorrectCount: number;
  skippedCount: number;
  accuracy: number;
  passed: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const quizAttemptSchema = new Schema<IQuizAttempt>(
  {
    quizSetId: { type: Schema.Types.ObjectId, ref: 'QuizSet', required: true },
    studentId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    attemptNumber: { type: Number, required: true, min: 1 },
    status: {
      type: String,
      enum: QUIZ_ATTEMPT_STATUSES,
      default: QuizAttemptStatus.IN_PROGRESS,
    },
    startedAt: { type: Date, required: true },
    deadlineAt: { type: Date, required: true },
    submittedAt: { type: Date, default: null },
    selectedLanguage: {
      type: String,
      enum: QUIZ_LANGUAGES,
      default: QuizLanguage.EN,
    },
    lastActivityAt: { type: Date, required: true },

    currentQuestionId: { type: Schema.Types.ObjectId, ref: 'QuizQuestion', default: null },
    currentQuestionOpenedAt: { type: Date, default: null },
    currentQuestionLastHeartbeatAt: { type: Date, default: null },
    processedEventIds: { type: [String], default: [] },

    totalTimeSpentMs: { type: Number, default: 0, min: 0 },
    score: { type: Number, default: 0 },
    totalMarks: { type: Number, default: 0, min: 0 },
    correctCount: { type: Number, default: 0, min: 0 },
    incorrectCount: { type: Number, default: 0, min: 0 },
    skippedCount: { type: Number, default: 0, min: 0 },
    accuracy: { type: Number, default: 0, min: 0, max: 100 },
    passed: { type: Boolean, default: false },
  },
  { timestamps: true }
);

// Atomically prevents duplicate IN_PROGRESS attempts for the same student & set.
quizAttemptSchema.index(
  { quizSetId: 1, studentId: 1 },
  {
    unique: true,
    partialFilterExpression: { status: QuizAttemptStatus.IN_PROGRESS },
    name: 'uniq_active_attempt_per_student_set',
  }
);
quizAttemptSchema.index({ quizSetId: 1, studentId: 1, attemptNumber: 1 }, { unique: true });
quizAttemptSchema.index({ status: 1, deadlineAt: 1 });
quizAttemptSchema.index({ quizSetId: 1, status: 1, deadlineAt: 1 });
quizAttemptSchema.index({ studentId: 1, createdAt: -1 });

export const QuizAttempt: Model<IQuizAttempt> = model<IQuizAttempt>(
  'QuizAttempt',
  quizAttemptSchema
);
