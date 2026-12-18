import { Schema, model, type Document, type Model, type Types } from 'mongoose';
import {
  QUIZ_ATTEMPT_STATUSES,
  QuizAttemptStatus,
} from '../../../constants/quiz.constants';

export interface IQuizResult extends Document {
  attemptId: Types.ObjectId;
  quizSetId: Types.ObjectId;
  studentId: Types.ObjectId;
  attemptNumber: number;

  // Denormalized academic scopes for efficient scoped leaderboards
  educationCategoryId: Types.ObjectId;
  authorityId: Types.ObjectId;
  institutionId?: Types.ObjectId | null;
  programId?: Types.ObjectId | null;
  academicLevelId?: Types.ObjectId | null;
  subjectId?: Types.ObjectId | null;

  totalMarks: number;
  obtainedMarks: number;
  percentage: number;
  correctCount: number;
  incorrectCount: number;
  skippedCount: number;
  accuracy: number;
  totalTimeSpentMs: number;
  passed: boolean;
  submissionType: QuizAttemptStatus;
  submittedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const quizResultSchema = new Schema<IQuizResult>(
  {
    attemptId: {
      type: Schema.Types.ObjectId,
      ref: 'QuizAttempt',
      required: true,
      unique: true,
    },
    quizSetId: { type: Schema.Types.ObjectId, ref: 'QuizSet', required: true },
    studentId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    attemptNumber: { type: Number, required: true, min: 1 },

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
    institutionId: { type: Schema.Types.ObjectId, ref: 'Institution', default: null },
    programId: { type: Schema.Types.ObjectId, ref: 'Program', default: null },
    academicLevelId: { type: Schema.Types.ObjectId, ref: 'AcademicLevel', default: null },
    subjectId: { type: Schema.Types.ObjectId, ref: 'PyqSubject', default: null },

    totalMarks: { type: Number, required: true, min: 0 },
    obtainedMarks: { type: Number, required: true },
    percentage: { type: Number, required: true },
    correctCount: { type: Number, required: true, min: 0 },
    incorrectCount: { type: Number, required: true, min: 0 },
    skippedCount: { type: Number, required: true, min: 0 },
    accuracy: { type: Number, required: true, min: 0, max: 100 },
    totalTimeSpentMs: { type: Number, required: true, min: 0 },
    passed: { type: Boolean, required: true },
    submissionType: {
      type: String,
      enum: QUIZ_ATTEMPT_STATUSES,
      default: QuizAttemptStatus.SUBMITTED,
    },
    submittedAt: { type: Date, required: true },
  },
  { timestamps: true }
);

quizResultSchema.index({
  quizSetId: 1,
  obtainedMarks: -1,
  accuracy: -1,
  totalTimeSpentMs: 1,
  submittedAt: 1,
});
quizResultSchema.index({
  subjectId: 1,
  obtainedMarks: -1,
  accuracy: -1,
  totalTimeSpentMs: 1,
});
quizResultSchema.index({
  academicLevelId: 1,
  obtainedMarks: -1,
  accuracy: -1,
  totalTimeSpentMs: 1,
});
quizResultSchema.index({
  programId: 1,
  obtainedMarks: -1,
  accuracy: -1,
  totalTimeSpentMs: 1,
});
quizResultSchema.index({ studentId: 1, quizSetId: 1, obtainedMarks: -1 });

export const QuizResult: Model<IQuizResult> = model<IQuizResult>('QuizResult', quizResultSchema);
