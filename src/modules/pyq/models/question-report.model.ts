import mongoose, { Schema, type HydratedDocument, type Model, type Types } from 'mongoose';
import {
  QUESTION_REPORT_REASONS,
  QUESTION_REPORT_STATUSES,
  QuestionReportReason,
  QuestionReportStatus,
} from '../../../constants/pyq.constants';
import { MODEL_NAMES } from '../../shared/constants';

export interface IQuestionReport {
  userId: Types.ObjectId;
  questionId: Types.ObjectId;
  questionVersion?: number;
  reason: QuestionReportReason;
  description?: string;
  status: QuestionReportStatus;
  reviewedBy?: Types.ObjectId;
  reviewedAt?: Date;
  reviewNote?: string;
  createdAt: Date;
  updatedAt: Date;
}

export type QuestionReportDocument = HydratedDocument<IQuestionReport>;

const questionReportSchema = new Schema<IQuestionReport>(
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
    reason: {
      type: String,
      enum: QUESTION_REPORT_REASONS,
      required: true,
    },
    description: { type: String, trim: true, maxlength: 5000 },
    status: {
      type: String,
      enum: QUESTION_REPORT_STATUSES,
      required: true,
      default: QuestionReportStatus.OPEN,
    },
    reviewedBy: { type: Schema.Types.ObjectId, ref: MODEL_NAMES.User },
    reviewedAt: { type: Date },
    reviewNote: { type: String, trim: true, maxlength: 2000 },
  },
  {
    timestamps: true,
    collection: 'pyq_question_reports',
    strict: true,
  }
);

questionReportSchema.index(
  { questionId: 1, status: 1, createdAt: -1 },
  { name: 'pyq_reports_question_status' }
);
questionReportSchema.index(
  { userId: 1, createdAt: -1 },
  { name: 'pyq_reports_user_createdAt' }
);
questionReportSchema.index(
  { status: 1, createdAt: -1 },
  { name: 'pyq_reports_status_createdAt' }
);

export const QuestionReport: Model<IQuestionReport> =
  mongoose.models[MODEL_NAMES.QuestionReport] ||
  mongoose.model<IQuestionReport>(MODEL_NAMES.QuestionReport, questionReportSchema);
