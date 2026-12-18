import mongoose, { Schema, type HydratedDocument, type Model, type Types } from 'mongoose';
import {
  ACADEMIC_ENTITY_STATUSES,
  AcademicEntityStatus,
  PROGRAM_TYPES,
  ProgramType,
} from '../../../constants/pyq.constants';
import { MODEL_NAMES } from '../../shared/constants';

/**
 * Degree or structured course under an education category (and optionally an authority).
 * Examples: BCA, B.Tech, BA, B.Com, B.Sc, MBA, CA Intermediate.
 */
export interface IProgram {
  name: string;
  shortName: string;
  programType: ProgramType;
  durationYears?: number;
  educationCategoryId: Types.ObjectId;
  authorityId?: Types.ObjectId;
  description?: string;
  status: AcademicEntityStatus;
  createdBy?: Types.ObjectId;
  updatedBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

export type ProgramDocument = HydratedDocument<IProgram>;

const programSchema = new Schema<IProgram>(
  {
    name: { type: String, required: true, trim: true, maxlength: 240 },
    shortName: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      maxlength: 64,
    },
    programType: {
      type: String,
      enum: PROGRAM_TYPES,
      required: true,
      default: ProgramType.UG,
    },
    durationYears: { type: Number, min: 1, max: 12 },
    educationCategoryId: {
      type: Schema.Types.ObjectId,
      ref: MODEL_NAMES.EducationCategory,
      required: true,
    },
    authorityId: {
      type: Schema.Types.ObjectId,
      ref: MODEL_NAMES.ExamAuthority,
    },
    description: { type: String, trim: true, maxlength: 3000 },
    status: {
      type: String,
      enum: ACADEMIC_ENTITY_STATUSES,
      required: true,
      default: AcademicEntityStatus.ACTIVE,
    },
    createdBy: { type: Schema.Types.ObjectId, ref: MODEL_NAMES.User },
    updatedBy: { type: Schema.Types.ObjectId, ref: MODEL_NAMES.User },
  },
  {
    timestamps: true,
    collection: 'pyq_programs',
    strict: true,
  }
);

programSchema.index(
  { educationCategoryId: 1, authorityId: 1, shortName: 1 },
  { unique: true, name: 'pyq_programs_cat_auth_shortName_unique' }
);
programSchema.index(
  { educationCategoryId: 1, status: 1, name: 1 },
  { name: 'pyq_programs_cat_status_name' }
);
programSchema.index(
  { authorityId: 1, status: 1 },
  { name: 'pyq_programs_authority_status' }
);

export const Program: Model<IProgram> =
  mongoose.models[MODEL_NAMES.Program] ||
  mongoose.model<IProgram>(MODEL_NAMES.Program, programSchema);
