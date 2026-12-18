import mongoose, { Schema, type HydratedDocument, type Model, type Types } from 'mongoose';
import {
  SOLUTION_SOURCES,
  SOLUTION_VERIFICATION_STATUSES,
  SolutionSource,
  SolutionVerificationStatus,
} from '../../../constants/pyq.constants';
import { MODEL_NAMES } from '../../shared/constants';
import { richContentSchema, type IRichContent } from './shared-content.schema';

export interface ISolutionStep {
  order: number;
  text: string;
  mathLatex?: string;
  assetId?: Types.ObjectId;
}

/**
 * Private grading / answer payload. Type-specific shape validated in services.
 * Never return on public question GET before attempt submission.
 */
export type ICorrectAnswer = Record<string, unknown>;

export interface IQuestionSolution {
  questionId: Types.ObjectId;
  questionVersion: number;
  correctAnswer: ICorrectAnswer;
  explanation?: IRichContent;
  summary?: string;
  steps: ISolutionStep[];
  alternativeMethods: ISolutionStep[];
  hints: string[];
  verifiedBy?: Types.ObjectId;
  verificationStatus: SolutionVerificationStatus;
  source: SolutionSource;
  createdBy: Types.ObjectId;
  updatedBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

export type QuestionSolutionDocument = HydratedDocument<IQuestionSolution>;

const solutionStepSchema = new Schema<ISolutionStep>(
  {
    order: { type: Number, required: true, min: 0 },
    text: { type: String, required: true, maxlength: 20_000 },
    mathLatex: { type: String, maxlength: 10_000 },
    assetId: { type: Schema.Types.ObjectId, ref: MODEL_NAMES.QuestionAsset },
  },
  { _id: false, strict: true }
);

const questionSolutionSchema = new Schema<IQuestionSolution>(
  {
    questionId: {
      type: Schema.Types.ObjectId,
      ref: MODEL_NAMES.Question,
      required: true,
    },
    questionVersion: { type: Number, required: true, min: 1, default: 1 },
    correctAnswer: {
      type: Schema.Types.Mixed,
      required: true,
      // Entire solution docs are admin/post-submit only; still hide by default.
      select: false,
    },
    explanation: { type: richContentSchema },
    summary: { type: String, trim: true, maxlength: 5000 },
    steps: { type: [solutionStepSchema], default: [] },
    alternativeMethods: { type: [solutionStepSchema], default: [] },
    hints: {
      type: [String],
      default: [],
      validate: {
        validator(value: string[]) {
          return value.every((h) => typeof h === 'string' && h.length <= 2000);
        },
        message: 'Each hint must be a string ≤ 2000 chars',
      },
    },
    verifiedBy: { type: Schema.Types.ObjectId, ref: MODEL_NAMES.User },
    verificationStatus: {
      type: String,
      enum: SOLUTION_VERIFICATION_STATUSES,
      required: true,
      default: SolutionVerificationStatus.PENDING,
    },
    source: {
      type: String,
      enum: SOLUTION_SOURCES,
      required: true,
      default: SolutionSource.ADMIN,
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: MODEL_NAMES.User,
      required: true,
    },
    updatedBy: { type: Schema.Types.ObjectId, ref: MODEL_NAMES.User },
  },
  {
    timestamps: true,
    collection: 'pyq_question_solutions',
    strict: true,
  }
);

questionSolutionSchema.pre('validate', function aiNeverAutoVerified() {
  if (
    this.source === SolutionSource.AI_GENERATED &&
    this.verificationStatus === SolutionVerificationStatus.VERIFIED &&
    !this.verifiedBy
  ) {
    this.invalidate(
      'verificationStatus',
      'AI-generated solutions cannot be VERIFIED without verifiedBy'
    );
  }
});

questionSolutionSchema.index(
  { questionId: 1, questionVersion: 1 },
  { unique: true, name: 'pyq_solutions_questionId_version_unique' }
);
questionSolutionSchema.index(
  { verificationStatus: 1, updatedAt: -1 },
  { name: 'pyq_solutions_verificationStatus' }
);

export const QuestionSolution: Model<IQuestionSolution> =
  mongoose.models[MODEL_NAMES.QuestionSolution] ||
  mongoose.model<IQuestionSolution>(MODEL_NAMES.QuestionSolution, questionSolutionSchema);
