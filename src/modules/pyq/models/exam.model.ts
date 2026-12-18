import mongoose, { Schema, type HydratedDocument, type Model, type Types } from 'mongoose';
import {
  EXAM_CATEGORIES,
  EXAM_STATUSES,
  ExamCategory,
  ExamStatus,
} from '../../../constants/pyq.constants';
import { MODEL_NAMES } from '../../shared/constants';

/**
 * Configurable examination master (CBSE, JEE Main, NEET, …).
 * Admins add new exams without code changes.
 */
export interface IExam {
  name: string;
  slug: string;
  code: string;
  category: ExamCategory;
  conductingOrganization?: string;
  description?: string;
  logoStorageKey?: string;
  supportedLanguages: string[];
  status: ExamStatus;
  createdBy: Types.ObjectId;
  updatedBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

export type ExamDocument = HydratedDocument<IExam>;

const examSchema = new Schema<IExam>(
  {
    name: { type: String, required: true, trim: true, maxlength: 200 },
    slug: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 200,
    },
    code: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      maxlength: 64,
    },
    category: {
      type: String,
      enum: EXAM_CATEGORIES,
      required: true,
    },
    conductingOrganization: { type: String, trim: true, maxlength: 300 },
    description: { type: String, trim: true, maxlength: 10_000 },
    logoStorageKey: { type: String, trim: true, maxlength: 512 },
    supportedLanguages: {
      type: [String],
      default: ['en'],
      validate: {
        validator(value: string[]) {
          return (
            Array.isArray(value) &&
            value.length > 0 &&
            value.every((l) => typeof l === 'string' && l.trim().length > 0 && l.length <= 16)
          );
        },
        message: 'supportedLanguages must be a non-empty list of language codes',
      },
    },
    status: {
      type: String,
      enum: EXAM_STATUSES,
      required: true,
      default: ExamStatus.ACTIVE,
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: MODEL_NAMES.User,
      required: true,
    },
    updatedBy: {
      type: Schema.Types.ObjectId,
      ref: MODEL_NAMES.User,
    },
  },
  {
    timestamps: true,
    collection: 'pyq_exams',
    strict: true,
  }
);

examSchema.index({ slug: 1 }, { unique: true, name: 'pyq_exams_slug_unique' });
examSchema.index({ code: 1 }, { unique: true, name: 'pyq_exams_code_unique' });
examSchema.index({ status: 1, category: 1 }, { name: 'pyq_exams_status_category' });
examSchema.index({ status: 1, name: 1 }, { name: 'pyq_exams_status_name' });

export const Exam: Model<IExam> =
  mongoose.models[MODEL_NAMES.Exam] || mongoose.model<IExam>(MODEL_NAMES.Exam, examSchema);
