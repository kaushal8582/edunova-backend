import mongoose, { Schema, type HydratedDocument, type Model, type Types } from 'mongoose';
import {
  ACADEMIC_ENTITY_STATUSES,
  AcademicEntityStatus,
} from '../../../constants/pyq.constants';
import { MODEL_NAMES } from '../../shared/constants';

/**
 * Context-scoped subject (collection `pyq_subjects`).
 * Same display name (e.g. Mathematics) may exist independently across different
 * boards, classes, streams, programs, or semesters.
 */
export interface IPyqSubject {
  examId?: Types.ObjectId;
  educationCategoryId?: Types.ObjectId;
  authorityId?: Types.ObjectId;
  programId?: Types.ObjectId;
  academicLevelId?: Types.ObjectId;
  stream?: string;
  name: string;
  slug: string;
  code: string;
  description?: string;
  languages: string[];
  displayOrder: number;
  status: AcademicEntityStatus;
  createdBy: Types.ObjectId;
  updatedBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

export type PyqSubjectDocument = HydratedDocument<IPyqSubject>;

const pyqSubjectSchema = new Schema<IPyqSubject>(
  {
    examId: {
      type: Schema.Types.ObjectId,
      ref: MODEL_NAMES.Exam,
    },
    educationCategoryId: {
      type: Schema.Types.ObjectId,
      ref: MODEL_NAMES.EducationCategory,
    },
    authorityId: {
      type: Schema.Types.ObjectId,
      ref: MODEL_NAMES.ExamAuthority,
    },
    programId: {
      type: Schema.Types.ObjectId,
      ref: MODEL_NAMES.Program,
    },
    academicLevelId: {
      type: Schema.Types.ObjectId,
      ref: MODEL_NAMES.AcademicLevel,
    },
    stream: {
      type: String,
      trim: true,
      maxlength: 80,
    },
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
    description: { type: String, trim: true, maxlength: 5000 },
    languages: {
      type: [String],
      default: ['en'],
      validate: {
        validator(value: string[]) {
          return (
            Array.isArray(value) &&
            value.every((l) => typeof l === 'string' && l.trim().length > 0 && l.length <= 16)
          );
        },
        message: 'languages must be language codes',
      },
    },
    displayOrder: { type: Number, required: true, default: 0, min: 0 },
    status: {
      type: String,
      enum: ACADEMIC_ENTITY_STATUSES,
      required: true,
      default: AcademicEntityStatus.ACTIVE,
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
    collection: 'pyq_subjects',
    strict: true,
  }
);

pyqSubjectSchema.index(
  { examId: 1, slug: 1 },
  {
    unique: true,
    partialFilterExpression: { examId: { $exists: true } },
    name: 'pyq_subjects_examId_slug_unique',
  }
);
pyqSubjectSchema.index(
  { examId: 1, code: 1 },
  {
    unique: true,
    partialFilterExpression: { examId: { $exists: true } },
    name: 'pyq_subjects_examId_code_unique',
  }
);
pyqSubjectSchema.index(
  { educationCategoryId: 1, authorityId: 1, programId: 1, academicLevelId: 1, stream: 1, code: 1 },
  {
    unique: true,
    partialFilterExpression: { educationCategoryId: { $exists: true } },
    name: 'pyq_subjects_v2_scope_code_unique',
  }
);
pyqSubjectSchema.index(
  { examId: 1, status: 1, displayOrder: 1 },
  { name: 'pyq_subjects_examId_status_order' }
);
pyqSubjectSchema.index(
  { educationCategoryId: 1, authorityId: 1, programId: 1, academicLevelId: 1, status: 1 },
  { name: 'pyq_subjects_v2_browse' }
);

export const PyqSubject: Model<IPyqSubject> =
  mongoose.models[MODEL_NAMES.PyqSubject] ||
  mongoose.model<IPyqSubject>(MODEL_NAMES.PyqSubject, pyqSubjectSchema);

/** Alias matching product language ("Subject"). */
export const Subject = PyqSubject;
