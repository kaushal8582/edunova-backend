import mongoose, { Schema, type HydratedDocument, type Model, type Types } from 'mongoose';
import {
  ACADEMIC_ENTITY_STATUSES,
  AcademicEntityStatus,
  INSTITUTION_TYPES,
  InstitutionType,
} from '../../../constants/pyq.constants';
import { MODEL_NAMES } from '../../shared/constants';

/**
 * Physical school, affiliated college, or university entity.
 * Kept distinct from ExamAuthority so university-wide papers can live once under
 * authorityId (institutionId = null) while college-internal papers scope to institutionId.
 */
export interface IInstitution {
  name: string;
  shortName?: string;
  institutionType: InstitutionType;
  /** Affiliated board / university / exam authority (ExamAuthority). */
  affiliatedAuthorityId?: Types.ObjectId;
  /** Optional parent university Institution if modeled as an Institution too. */
  universityId?: Types.ObjectId;
  address?: string;
  city?: string;
  state?: string;
  country: string;
  status: AcademicEntityStatus;
  createdBy?: Types.ObjectId;
  updatedBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

export type InstitutionDocument = HydratedDocument<IInstitution>;

const institutionSchema = new Schema<IInstitution>(
  {
    name: { type: String, required: true, trim: true, maxlength: 240 },
    shortName: { type: String, trim: true, uppercase: true, maxlength: 64 },
    institutionType: {
      type: String,
      enum: INSTITUTION_TYPES,
      required: true,
    },
    affiliatedAuthorityId: {
      type: Schema.Types.ObjectId,
      ref: MODEL_NAMES.ExamAuthority,
    },
    universityId: {
      type: Schema.Types.ObjectId,
      ref: MODEL_NAMES.Institution,
    },
    address: { type: String, trim: true, maxlength: 500 },
    city: { type: String, trim: true, maxlength: 120 },
    state: { type: String, trim: true, maxlength: 120 },
    country: { type: String, required: true, trim: true, maxlength: 100, default: 'India' },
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
    collection: 'pyq_institutions',
    strict: true,
  }
);

institutionSchema.index(
  { name: 1, institutionType: 1, affiliatedAuthorityId: 1 },
  { unique: true, name: 'pyq_institutions_name_type_authority_unique' }
);
institutionSchema.index(
  { affiliatedAuthorityId: 1, status: 1, name: 1 },
  { name: 'pyq_institutions_authority_status_name' }
);
institutionSchema.index(
  { institutionType: 1, status: 1 },
  { name: 'pyq_institutions_type_status' }
);

export const Institution: Model<IInstitution> =
  mongoose.models[MODEL_NAMES.Institution] ||
  mongoose.model<IInstitution>(MODEL_NAMES.Institution, institutionSchema);
