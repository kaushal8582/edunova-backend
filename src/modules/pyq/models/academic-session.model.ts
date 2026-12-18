import mongoose, { Schema, type HydratedDocument, type Model, type Types } from 'mongoose';
import {
  ACADEMIC_ENTITY_STATUSES,
  AcademicEntityStatus,
} from '../../../constants/pyq.constants';
import { MODEL_NAMES } from '../../shared/constants';

/**
 * Academic cohort / session window (e.g. 2024-2027, 2025-2028).
 */
export interface IAcademicSession {
  name: string;
  startYear: number;
  endYear: number;
  educationCategoryId: Types.ObjectId;
  programId?: Types.ObjectId;
  status: AcademicEntityStatus;
  createdBy?: Types.ObjectId;
  updatedBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

export type AcademicSessionDocument = HydratedDocument<IAcademicSession>;

const academicSessionSchema = new Schema<IAcademicSession>(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    startYear: { type: Number, required: true, min: 1950, max: 2150 },
    endYear: { type: Number, required: true, min: 1950, max: 2150 },
    educationCategoryId: {
      type: Schema.Types.ObjectId,
      ref: MODEL_NAMES.EducationCategory,
      required: true,
    },
    programId: {
      type: Schema.Types.ObjectId,
      ref: MODEL_NAMES.Program,
    },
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
    collection: 'pyq_academic_sessions',
    strict: true,
  }
);

academicSessionSchema.index(
  { educationCategoryId: 1, programId: 1, name: 1 },
  { unique: true, name: 'pyq_academic_sessions_cat_prog_name_unique' }
);
academicSessionSchema.index(
  { programId: 1, status: 1, startYear: -1 },
  { name: 'pyq_academic_sessions_prog_status_startYear' }
);

export const AcademicSession: Model<IAcademicSession> =
  mongoose.models[MODEL_NAMES.AcademicSession] ||
  mongoose.model<IAcademicSession>(MODEL_NAMES.AcademicSession, academicSessionSchema);
