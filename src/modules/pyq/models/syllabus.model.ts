import mongoose, { Schema, type HydratedDocument, type Model, type Types } from 'mongoose';
import {
  SYLLABUS_STATUSES,
  SyllabusStatus,
} from '../../../constants/pyq.constants';
import { MODEL_NAMES } from '../../shared/constants';

/**
 * Versioned syllabus tying exam + optional academic level + subject.
 * Multiple versions allowed as exam patterns change over time.
 */
export interface ISyllabus {
  examId: Types.ObjectId;
  academicLevelId?: Types.ObjectId;
  subjectId: Types.ObjectId;
  name: string;
  version: string;
  effectiveFrom?: Date;
  effectiveTo?: Date;
  status: SyllabusStatus;
  createdBy: Types.ObjectId;
  updatedBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

export type SyllabusDocument = HydratedDocument<ISyllabus>;

const syllabusSchema = new Schema<ISyllabus>(
  {
    examId: {
      type: Schema.Types.ObjectId,
      ref: MODEL_NAMES.Exam,
      required: true,
    },
    academicLevelId: {
      type: Schema.Types.ObjectId,
      ref: MODEL_NAMES.AcademicLevel,
    },
    subjectId: {
      type: Schema.Types.ObjectId,
      ref: MODEL_NAMES.PyqSubject,
      required: true,
    },
    name: { type: String, required: true, trim: true, maxlength: 300 },
    version: { type: String, required: true, trim: true, maxlength: 64 },
    effectiveFrom: { type: Date },
    effectiveTo: { type: Date },
    status: {
      type: String,
      enum: SYLLABUS_STATUSES,
      required: true,
      default: SyllabusStatus.DRAFT,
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
    collection: 'pyq_syllabi',
    strict: true,
  }
);

syllabusSchema.pre('validate', function validateEffectiveRange() {
  if (this.effectiveFrom && this.effectiveTo && this.effectiveTo < this.effectiveFrom) {
    this.invalidate('effectiveTo', 'effectiveTo must be on or after effectiveFrom');
  }
});

syllabusSchema.index(
  { examId: 1, subjectId: 1, version: 1, academicLevelId: 1 },
  { unique: true, name: 'pyq_syllabi_exam_subject_version_level_unique' }
);
syllabusSchema.index(
  { examId: 1, status: 1, subjectId: 1 },
  { name: 'pyq_syllabi_exam_status_subject' }
);
syllabusSchema.index({ subjectId: 1, status: 1 }, { name: 'pyq_syllabi_subject_status' });

export const Syllabus: Model<ISyllabus> =
  mongoose.models[MODEL_NAMES.Syllabus] ||
  mongoose.model<ISyllabus>(MODEL_NAMES.Syllabus, syllabusSchema);
