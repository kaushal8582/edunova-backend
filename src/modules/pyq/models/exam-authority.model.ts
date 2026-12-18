import mongoose, { Schema, type HydratedDocument, type Model, type Types } from 'mongoose';
import {
  ACADEMIC_ENTITY_STATUSES,
  AcademicEntityStatus,
  EXAM_AUTHORITY_TYPES,
  ExamAuthorityType,
} from '../../../constants/pyq.constants';
import { MODEL_NAMES } from '../../shared/constants';

/**
 * Configurable Board, University, Exam-Conducting Body, or Professional Council.
 * Examples: BSEB, CBSE, BRABU, NTA (JEE/NEET), UPSC, ICAI.
 */
export interface IExamAuthority {
  name: string;
  shortName: string;
  type: ExamAuthorityType;
  educationCategoryId?: Types.ObjectId;
  country: string;
  state?: string;
  description?: string;
  status: AcademicEntityStatus;
  /** Optional link to legacy Exam document created before PYQ v2 migration. */
  legacyExamId?: Types.ObjectId;
  createdBy?: Types.ObjectId;
  updatedBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

export type ExamAuthorityDocument = HydratedDocument<IExamAuthority>;

const examAuthoritySchema = new Schema<IExamAuthority>(
  {
    name: { type: String, required: true, trim: true, maxlength: 240 },
    shortName: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      maxlength: 64,
    },
    type: {
      type: String,
      enum: EXAM_AUTHORITY_TYPES,
      required: true,
    },
    educationCategoryId: {
      type: Schema.Types.ObjectId,
      ref: MODEL_NAMES.EducationCategory,
    },
    country: { type: String, required: true, trim: true, maxlength: 100, default: 'India' },
    state: { type: String, trim: true, maxlength: 120 },
    description: { type: String, trim: true, maxlength: 5000 },
    status: {
      type: String,
      enum: ACADEMIC_ENTITY_STATUSES,
      required: true,
      default: AcademicEntityStatus.ACTIVE,
    },
    legacyExamId: { type: Schema.Types.ObjectId, ref: MODEL_NAMES.Exam },
    createdBy: { type: Schema.Types.ObjectId, ref: MODEL_NAMES.User },
    updatedBy: { type: Schema.Types.ObjectId, ref: MODEL_NAMES.User },
  },
  {
    timestamps: true,
    collection: 'pyq_exam_authorities',
    strict: true,
  }
);

examAuthoritySchema.index(
  { shortName: 1, type: 1 },
  { unique: true, name: 'pyq_exam_authorities_shortName_type_unique' }
);
examAuthoritySchema.index(
  { educationCategoryId: 1, status: 1, name: 1 },
  { name: 'pyq_exam_authorities_cat_status_name' }
);
examAuthoritySchema.index(
  { type: 1, status: 1 },
  { name: 'pyq_exam_authorities_type_status' }
);
examAuthoritySchema.index(
  { legacyExamId: 1 },
  {
    unique: true,
    partialFilterExpression: { legacyExamId: { $exists: true } },
    name: 'pyq_exam_authorities_legacyExamId_unique',
  }
);

export const ExamAuthority: Model<IExamAuthority> =
  mongoose.models[MODEL_NAMES.ExamAuthority] ||
  mongoose.model<IExamAuthority>(MODEL_NAMES.ExamAuthority, examAuthoritySchema);
