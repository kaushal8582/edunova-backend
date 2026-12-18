import { Schema, model, type Document, type Model, type Types } from 'mongoose';
import {
  QUIZ_QUESTION_TYPES,
  QuizQuestionType,
} from '../../../constants/quiz.constants';

export interface IBilingualText {
  en: string;
  hi: string;
}

export interface IQuizImageAsset {
  storageKey: string;
  storageProvider: string;
  mimeType: string;
  sizeBytes: number;
  originalFileName: string;
  uploadedAt: Date;
}

export interface IQuizOption {
  optionId: string;
  text: IBilingualText;
  image?: IQuizImageAsset | null;
  order: number;
}

export interface IQuizQuestion extends Document {
  quizSetId: Types.ObjectId;
  questionType: QuizQuestionType;
  questionText: IBilingualText;
  questionImage?: IQuizImageAsset | null;
  options: IQuizOption[];
  /** Private server-side correct option identifier (stable UUID, never array index). */
  correctOptionId: string;
  explanation: IBilingualText;
  explanationImage?: IQuizImageAsset | null;
  /** Positive marks for this question (defaults to parent QuizSet.positiveMarks). */
  marks: number;
  /** Optional per-question negative marks override (null uses parent QuizSet.negativeMarks). */
  negativeMarks?: number | null;
  order: number;
  isActive: boolean;
  createdBy: Types.ObjectId;
  updatedBy?: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const bilingualTextSchema = new Schema<IBilingualText>(
  {
    en: { type: String, default: '', trim: true, maxlength: 5000 },
    hi: { type: String, default: '', trim: true, maxlength: 5000 },
  },
  { _id: false }
);

const quizImageAssetSchema = new Schema<IQuizImageAsset>(
  {
    storageKey: { type: String, required: true },
    storageProvider: { type: String, required: true },
    mimeType: { type: String, required: true },
    sizeBytes: { type: Number, required: true, min: 1 },
    originalFileName: { type: String, required: true },
    uploadedAt: { type: Date, default: () => new Date() },
  },
  { _id: false }
);

const quizOptionSchema = new Schema<IQuizOption>(
  {
    optionId: { type: String, required: true, trim: true },
    text: { type: bilingualTextSchema, default: () => ({ en: '', hi: '' }) },
    image: { type: quizImageAssetSchema, default: null },
    order: { type: Number, required: true, min: 1 },
  },
  { _id: false }
);

const quizQuestionSchema = new Schema<IQuizQuestion>(
  {
    quizSetId: {
      type: Schema.Types.ObjectId,
      ref: 'QuizSet',
      required: true,
    },
    questionType: {
      type: String,
      enum: QUIZ_QUESTION_TYPES,
      default: QuizQuestionType.MCQ_SINGLE,
    },
    questionText: {
      type: bilingualTextSchema,
      default: () => ({ en: '', hi: '' }),
    },
    questionImage: {
      type: quizImageAssetSchema,
      default: null,
    },
    options: {
      type: [quizOptionSchema],
      required: true,
      validate: {
        validator: (opts: IQuizOption[]) => Array.isArray(opts) && opts.length >= 2,
        message: 'A question must have at least two options',
      },
    },
    correctOptionId: {
      type: String,
      required: true,
      trim: true,
    },
    explanation: {
      type: bilingualTextSchema,
      default: () => ({ en: '', hi: '' }),
    },
    explanationImage: {
      type: quizImageAssetSchema,
      default: null,
    },
    marks: { type: Number, required: true, min: 0 },
    negativeMarks: { type: Number, default: null, min: 0 },
    order: { type: Number, required: true, min: 1 },
    isActive: { type: Boolean, default: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

quizQuestionSchema.index({ quizSetId: 1, order: 1 });
quizQuestionSchema.index({ quizSetId: 1, isActive: 1, order: 1 });
quizQuestionSchema.index({ 'questionImage.storageKey': 1 }, { sparse: true });
quizQuestionSchema.index({ 'options.image.storageKey': 1 }, { sparse: true });
quizQuestionSchema.index({ 'explanationImage.storageKey': 1 }, { sparse: true });

export const QuizQuestion: Model<IQuizQuestion> = model<IQuizQuestion>(
  'QuizQuestion',
  quizQuestionSchema
);
