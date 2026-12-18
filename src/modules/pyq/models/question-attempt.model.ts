import mongoose, { Schema, type HydratedDocument, type Model, type Types } from 'mongoose';
import {
  QUESTION_ATTEMPT_STATUSES,
  QuestionAttemptStatus,
} from '../../../constants/pyq.constants';
import { MODEL_NAMES } from '../../shared/constants';

/**
 * Per-question answer within a test attempt.
 * `answer` shape mirrors student payload (optionIds, value, text, pairs, …).
 */
export interface IQuestionAttempt {
  testAttemptId: Types.ObjectId;
  userId: Types.ObjectId;
  questionId: Types.ObjectId;
  questionVersion: number;
  answer?: Record<string, unknown>;
  isCorrect?: boolean | null;
  marksAwarded: number;
  timeSpentSeconds: number;
  hintsUsed: number;
  status: QuestionAttemptStatus;
  answeredAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export type QuestionAttemptDocument = HydratedDocument<IQuestionAttempt>;

const questionAttemptSchema = new Schema<IQuestionAttempt>(
  {
    testAttemptId: {
      type: Schema.Types.ObjectId,
      ref: MODEL_NAMES.TestAttempt,
      required: true,
    },
    userId: {
      type: Schema.Types.ObjectId,
      ref: MODEL_NAMES.User,
      required: true,
    },
    questionId: {
      type: Schema.Types.ObjectId,
      ref: MODEL_NAMES.Question,
      required: true,
    },
    questionVersion: { type: Number, required: true, min: 1 },
    answer: { type: Schema.Types.Mixed },
    isCorrect: { type: Boolean, default: null },
    marksAwarded: { type: Number, required: true, default: 0 },
    timeSpentSeconds: { type: Number, required: true, default: 0, min: 0 },
    hintsUsed: { type: Number, required: true, default: 0, min: 0 },
    status: {
      type: String,
      enum: QUESTION_ATTEMPT_STATUSES,
      required: true,
      default: QuestionAttemptStatus.NOT_VISITED,
    },
    answeredAt: { type: Date },
  },
  {
    timestamps: true,
    collection: 'pyq_question_attempts',
    strict: true,
  }
);

questionAttemptSchema.index(
  { testAttemptId: 1, questionId: 1 },
  { unique: true, name: 'pyq_q_attempts_test_question_unique' }
);
questionAttemptSchema.index(
  { userId: 1, questionId: 1, createdAt: -1 },
  { name: 'pyq_q_attempts_user_question' }
);
questionAttemptSchema.index({ testAttemptId: 1, status: 1 }, { name: 'pyq_q_attempts_test_status' });

export const QuestionAttempt: Model<IQuestionAttempt> =
  mongoose.models[MODEL_NAMES.QuestionAttempt] ||
  mongoose.model<IQuestionAttempt>(MODEL_NAMES.QuestionAttempt, questionAttemptSchema);
