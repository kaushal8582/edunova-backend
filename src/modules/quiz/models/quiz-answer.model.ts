import { Schema, model, type Document, type Model, type Types } from 'mongoose';
import {
  QUIZ_ANSWER_STATUSES,
  QuizAnswerStatus,
} from '../../../constants/quiz.constants';

export interface IQuestionViewSession {
  openedAt: Date;
  closedAt?: Date | null;
  durationMs: number;
}

export interface IQuizAnswer extends Document {
  attemptId: Types.ObjectId;
  quizSetId: Types.ObjectId;
  questionId: Types.ObjectId;
  studentId: Types.ObjectId;
  selectedOptionId?: string | null;
  answerStatus: QuizAnswerStatus;
  firstOpenedAt?: Date | null;
  lastOpenedAt?: Date | null;
  totalTimeSpentMs: number;
  viewSessions: IQuestionViewSession[];
  answeredAt?: Date | null;
  isMarkedForReview: boolean;
  isCorrect?: boolean | null;
  marksAwarded: number;
  createdAt: Date;
  updatedAt: Date;
}

const viewSessionSchema = new Schema<IQuestionViewSession>(
  {
    openedAt: { type: Date, required: true },
    closedAt: { type: Date, default: null },
    durationMs: { type: Number, default: 0, min: 0 },
  },
  { _id: false }
);

const quizAnswerSchema = new Schema<IQuizAnswer>(
  {
    attemptId: { type: Schema.Types.ObjectId, ref: 'QuizAttempt', required: true },
    quizSetId: { type: Schema.Types.ObjectId, ref: 'QuizSet', required: true },
    questionId: { type: Schema.Types.ObjectId, ref: 'QuizQuestion', required: true },
    studentId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    selectedOptionId: { type: String, default: null, trim: true },
    answerStatus: {
      type: String,
      enum: QUIZ_ANSWER_STATUSES,
      default: QuizAnswerStatus.UNVISITED,
    },
    firstOpenedAt: { type: Date, default: null },
    lastOpenedAt: { type: Date, default: null },
    totalTimeSpentMs: { type: Number, default: 0, min: 0 },
    viewSessions: { type: [viewSessionSchema], default: [] },
    answeredAt: { type: Date, default: null },
    isMarkedForReview: { type: Boolean, default: false },
    isCorrect: { type: Boolean, default: null },
    marksAwarded: { type: Number, default: 0 },
  },
  { timestamps: true }
);

quizAnswerSchema.index({ attemptId: 1, questionId: 1 }, { unique: true });
quizAnswerSchema.index({ quizSetId: 1, questionId: 1 });
quizAnswerSchema.index({ studentId: 1, attemptId: 1 });

export const QuizAnswer: Model<IQuizAnswer> = model<IQuizAnswer>('QuizAnswer', quizAnswerSchema);
