import mongoose, { Schema, type HydratedDocument, type Model, type Types } from 'mongoose';
import {
  ACADEMIC_ENTITY_STATUSES,
  AcademicEntityStatus,
  EDUCATION_CATEGORY_NAMES,
  EducationCategoryName,
} from '../../../constants/pyq.constants';
import { MODEL_NAMES } from '../../shared/constants';

export interface IEducationCategory {
  name: EducationCategoryName;
  label: string;
  description?: string;
  status: AcademicEntityStatus;
  sortOrder: number;
  createdBy?: Types.ObjectId;
  updatedBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

export type EducationCategoryDocument = HydratedDocument<IEducationCategory>;

const educationCategorySchema = new Schema<IEducationCategory>(
  {
    name: {
      type: String,
      enum: EDUCATION_CATEGORY_NAMES,
      required: true,
      uppercase: true,
      trim: true,
    },
    label: { type: String, required: true, trim: true, maxlength: 120 },
    description: { type: String, trim: true, maxlength: 2000 },
    status: {
      type: String,
      enum: ACADEMIC_ENTITY_STATUSES,
      required: true,
      default: AcademicEntityStatus.ACTIVE,
    },
    sortOrder: { type: Number, required: true, default: 0, min: 0 },
    createdBy: { type: Schema.Types.ObjectId, ref: MODEL_NAMES.User },
    updatedBy: { type: Schema.Types.ObjectId, ref: MODEL_NAMES.User },
  },
  {
    timestamps: true,
    collection: 'pyq_education_categories',
    strict: true,
  }
);

educationCategorySchema.index(
  { name: 1 },
  { unique: true, name: 'pyq_education_categories_name_unique' }
);
educationCategorySchema.index(
  { status: 1, sortOrder: 1 },
  { name: 'pyq_education_categories_status_sortOrder' }
);

export const EducationCategory: Model<IEducationCategory> =
  mongoose.models[MODEL_NAMES.EducationCategory] ||
  mongoose.model<IEducationCategory>(MODEL_NAMES.EducationCategory, educationCategorySchema);
