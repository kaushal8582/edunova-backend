import { Schema, model, type Document, type Model, type Types } from 'mongoose';

export interface IQuizJoin extends Document {
  quizSetId: Types.ObjectId;
  studentId: Types.ObjectId;
  joinedAt: Date;
  /** Set when the T−5 start reminder was delivered to this student. */
  reminderSentAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const quizJoinSchema = new Schema<IQuizJoin>(
  {
    quizSetId: { type: Schema.Types.ObjectId, ref: 'QuizSet', required: true },
    studentId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    joinedAt: { type: Date, required: true, default: () => new Date() },
    reminderSentAt: { type: Date, default: null },
  },
  { timestamps: true }
);

quizJoinSchema.index({ quizSetId: 1, studentId: 1 }, { unique: true });
quizJoinSchema.index({ studentId: 1, joinedAt: -1 });
quizJoinSchema.index({ quizSetId: 1, reminderSentAt: 1 });

export const QuizJoin: Model<IQuizJoin> =
  (global as unknown as { QuizJoinModel?: Model<IQuizJoin> }).QuizJoinModel ||
  model<IQuizJoin>('QuizJoin', quizJoinSchema);

(global as unknown as { QuizJoinModel?: Model<IQuizJoin> }).QuizJoinModel = QuizJoin;
