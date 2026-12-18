import mongoose, { Schema, type HydratedDocument, type Model, type Types } from 'mongoose';
import { MODEL_NAMES } from '../../shared/constants';

/** Aggregated per-topic performance for weak-topic recommendations. */
export interface IUserTopicStats {
  userId: Types.ObjectId;
  topicId: Types.ObjectId;
  examId?: Types.ObjectId;
  subjectId?: Types.ObjectId;
  chapterId?: Types.ObjectId;
  totalAttempts: number;
  correctAttempts: number;
  incorrectAttempts: number;
  accuracy: number;
  averageTimeSeconds: number;
  totalTimeSeconds: number;
  lastAttemptAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export type UserTopicStatsDocument = HydratedDocument<IUserTopicStats>;

const userTopicStatsSchema = new Schema<IUserTopicStats>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: MODEL_NAMES.User,
      required: true,
    },
    topicId: {
      type: Schema.Types.ObjectId,
      ref: MODEL_NAMES.PyqTopic,
      required: true,
    },
    examId: { type: Schema.Types.ObjectId, ref: MODEL_NAMES.Exam },
    subjectId: { type: Schema.Types.ObjectId, ref: MODEL_NAMES.PyqSubject },
    chapterId: { type: Schema.Types.ObjectId, ref: MODEL_NAMES.PyqChapter },
    totalAttempts: { type: Number, required: true, default: 0, min: 0 },
    correctAttempts: { type: Number, required: true, default: 0, min: 0 },
    incorrectAttempts: { type: Number, required: true, default: 0, min: 0 },
    accuracy: { type: Number, required: true, default: 0, min: 0, max: 100 },
    averageTimeSeconds: { type: Number, required: true, default: 0, min: 0 },
    totalTimeSeconds: { type: Number, required: true, default: 0, min: 0 },
    lastAttemptAt: { type: Date },
  },
  {
    timestamps: true,
    collection: 'pyq_user_topic_stats',
    strict: true,
  }
);

userTopicStatsSchema.index(
  { userId: 1, topicId: 1 },
  { unique: true, name: 'pyq_topic_stats_user_topic_unique' }
);
userTopicStatsSchema.index(
  { userId: 1, accuracy: 1, totalAttempts: -1 },
  { name: 'pyq_topic_stats_user_accuracy' }
);

export const UserTopicStats: Model<IUserTopicStats> =
  mongoose.models[MODEL_NAMES.UserTopicStats] ||
  mongoose.model<IUserTopicStats>(MODEL_NAMES.UserTopicStats, userTopicStatsSchema);
