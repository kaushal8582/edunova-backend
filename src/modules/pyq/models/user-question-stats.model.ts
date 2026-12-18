import mongoose, { Schema, type HydratedDocument, type Model, type Types } from 'mongoose';
import { MODEL_NAMES } from '../../shared/constants';

export interface IUserQuestionStats {
  userId: Types.ObjectId;
  questionId: Types.ObjectId;
  examId?: Types.ObjectId;
  subjectId?: Types.ObjectId;
  chapterId?: Types.ObjectId;
  topicIds: Types.ObjectId[];
  totalAttempts: number;
  correctAttempts: number;
  incorrectAttempts: number;
  accuracy: number;
  averageTimeSeconds: number;
  totalTimeSeconds: number;
  lastAttemptAt?: Date;
  lastCorrectAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export type UserQuestionStatsDocument = HydratedDocument<IUserQuestionStats>;

const userQuestionStatsSchema = new Schema<IUserQuestionStats>(
  {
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
    examId: { type: Schema.Types.ObjectId, ref: MODEL_NAMES.Exam },
    subjectId: { type: Schema.Types.ObjectId, ref: MODEL_NAMES.PyqSubject },
    chapterId: { type: Schema.Types.ObjectId, ref: MODEL_NAMES.PyqChapter },
    topicIds: {
      type: [{ type: Schema.Types.ObjectId, ref: MODEL_NAMES.PyqTopic }],
      default: [],
    },
    totalAttempts: { type: Number, required: true, default: 0, min: 0 },
    correctAttempts: { type: Number, required: true, default: 0, min: 0 },
    incorrectAttempts: { type: Number, required: true, default: 0, min: 0 },
    accuracy: { type: Number, required: true, default: 0, min: 0, max: 100 },
    averageTimeSeconds: { type: Number, required: true, default: 0, min: 0 },
    totalTimeSeconds: { type: Number, required: true, default: 0, min: 0 },
    lastAttemptAt: { type: Date },
    lastCorrectAt: { type: Date },
  },
  {
    timestamps: true,
    collection: 'pyq_user_question_stats',
    strict: true,
  }
);

userQuestionStatsSchema.index(
  { userId: 1, questionId: 1 },
  { unique: true, name: 'pyq_q_stats_user_question_unique' }
);
userQuestionStatsSchema.index(
  { userId: 1, subjectId: 1, accuracy: 1 },
  { name: 'pyq_q_stats_user_subject_accuracy' }
);
userQuestionStatsSchema.index(
  { userId: 1, lastAttemptAt: -1 },
  { name: 'pyq_q_stats_user_lastAttemptAt' }
);

export const UserQuestionStats: Model<IUserQuestionStats> =
  mongoose.models[MODEL_NAMES.UserQuestionStats] ||
  mongoose.model<IUserQuestionStats>(MODEL_NAMES.UserQuestionStats, userQuestionStatsSchema);
