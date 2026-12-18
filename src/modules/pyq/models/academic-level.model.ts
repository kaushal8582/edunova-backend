import mongoose, { Schema, type HydratedDocument, type Model, type Types } from 'mongoose';
import {
  ACADEMIC_ENTITY_STATUSES,
  ACADEMIC_LEVEL_TYPES,
  AcademicEntityStatus,
  AcademicLevelType,
} from '../../../constants/pyq.constants';
import { MODEL_NAMES } from '../../shared/constants';

/**
 * Flexible academic level model:
 * Class 10, Class 12, Year 1, Semester 1, Semester 2, Prelims, Mains, etc.
 * Supports both upgraded EducationCategory/Program hierarchy and legacy examId.
 */
export interface IAcademicLevel {
  examId?: Types.ObjectId;
  educationCategoryId?: Types.ObjectId;
  authorityId?: Types.ObjectId;
  programId?: Types.ObjectId;
  parentLevelId?: Types.ObjectId;
  name: string;
  code: string;
  levelType: AcademicLevelType;
  displayOrder: number;
  sortOrder: number;
  status: AcademicEntityStatus;
  createdBy: Types.ObjectId;
  updatedBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

export type AcademicLevelDocument = HydratedDocument<IAcademicLevel>;

const academicLevelSchema = new Schema<IAcademicLevel>(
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
    parentLevelId: {
      type: Schema.Types.ObjectId,
      ref: MODEL_NAMES.AcademicLevel,
    },
    name: { type: String, required: true, trim: true, maxlength: 200 },
    code: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      maxlength: 64,
    },
    levelType: {
      type: String,
      enum: ACADEMIC_LEVEL_TYPES,
      required: true,
      default: AcademicLevelType.CLASS,
    },
    displayOrder: { type: Number, required: true, default: 0, min: 0 },
    sortOrder: { type: Number, required: true, default: 0, min: 0 },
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
    collection: 'pyq_academic_levels',
    strict: true,
  }
);

academicLevelSchema.index(
  { examId: 1, code: 1 },
  {
    unique: true,
    partialFilterExpression: { examId: { $exists: true } },
    name: 'pyq_academic_levels_examId_code_unique',
  }
);
academicLevelSchema.index(
  { educationCategoryId: 1, authorityId: 1, programId: 1, code: 1 },
  {
    unique: true,
    partialFilterExpression: { educationCategoryId: { $exists: true } },
    name: 'pyq_academic_levels_v2_scope_code_unique',
  }
);
academicLevelSchema.index(
  { examId: 1, status: 1, displayOrder: 1 },
  { name: 'pyq_academic_levels_examId_status_order' }
);
academicLevelSchema.index(
  { educationCategoryId: 1, authorityId: 1, programId: 1, status: 1, sortOrder: 1 },
  { name: 'pyq_academic_levels_v2_browse' }
);

export const AcademicLevel: Model<IAcademicLevel> =
  mongoose.models[MODEL_NAMES.AcademicLevel] ||
  mongoose.model<IAcademicLevel>(MODEL_NAMES.AcademicLevel, academicLevelSchema);
