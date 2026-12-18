import mongoose, { Schema, type HydratedDocument, type Model, type Types } from 'mongoose';
import { MODEL_NAMES } from '../../shared/constants';

/**
 * Student bookmark for a PYQ question (distinct from ebook Bookmark model).
 */
export interface IUserQuestionBookmark {
  userId: Types.ObjectId;
  questionId: Types.ObjectId;
  questionVersion?: number;
  note?: string;
  createdAt: Date;
  updatedAt: Date;
}

export type UserQuestionBookmarkDocument = HydratedDocument<IUserQuestionBookmark>;

const userQuestionBookmarkSchema = new Schema<IUserQuestionBookmark>(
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
    questionVersion: { type: Number, min: 1 },
    note: { type: String, trim: true, maxlength: 2000 },
  },
  {
    timestamps: true,
    collection: 'pyq_user_question_bookmarks',
    strict: true,
  }
);

userQuestionBookmarkSchema.index(
  { userId: 1, questionId: 1 },
  { unique: true, name: 'pyq_bookmarks_user_question_unique' }
);
userQuestionBookmarkSchema.index(
  { userId: 1, createdAt: -1 },
  { name: 'pyq_bookmarks_user_createdAt' }
);

export const UserQuestionBookmark: Model<IUserQuestionBookmark> =
  mongoose.models[MODEL_NAMES.UserQuestionBookmark] ||
  mongoose.model<IUserQuestionBookmark>(
    MODEL_NAMES.UserQuestionBookmark,
    userQuestionBookmarkSchema
  );
