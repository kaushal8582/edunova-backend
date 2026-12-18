import mongoose, { Schema, type HydratedDocument, type Model, type Types } from 'mongoose';
import {
  ACADEMIC_ENTITY_STATUSES,
  AcademicEntityStatus,
} from '../../../constants/pyq.constants';
import { MODEL_NAMES } from '../../shared/constants';

/**
 * Syllabus chapter / unit. Supports nesting via parentChapterId.
 * Mongoose model name: PyqChapter (distinct from BookChapter).
 */
export interface IPyqChapter {
  examId: Types.ObjectId;
  syllabusId: Types.ObjectId;
  subjectId: Types.ObjectId;
  name: string;
  slug: string;
  chapterNumber?: number;
  description?: string;
  parentChapterId?: Types.ObjectId;
  displayOrder: number;
  status: AcademicEntityStatus;
  createdBy: Types.ObjectId;
  updatedBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

export type PyqChapterDocument = HydratedDocument<IPyqChapter>;

const pyqChapterSchema = new Schema<IPyqChapter>(
  {
    examId: {
      type: Schema.Types.ObjectId,
      ref: MODEL_NAMES.Exam,
      required: true,
    },
    syllabusId: {
      type: Schema.Types.ObjectId,
      ref: MODEL_NAMES.Syllabus,
      required: true,
    },
    subjectId: {
      type: Schema.Types.ObjectId,
      ref: MODEL_NAMES.PyqSubject,
      required: true,
    },
    name: { type: String, required: true, trim: true, maxlength: 300 },
    slug: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 300,
    },
    chapterNumber: { type: Number, min: 0 },
    description: { type: String, trim: true, maxlength: 5000 },
    parentChapterId: {
      type: Schema.Types.ObjectId,
      ref: MODEL_NAMES.PyqChapter,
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
    collection: 'pyq_chapters',
    strict: true,
  }
);

pyqChapterSchema.pre('validate', function preventSelfParent() {
  if (this.parentChapterId && this._id && this.parentChapterId.equals(this._id)) {
    this.invalidate('parentChapterId', 'Chapter cannot be its own parent');
  }
});

pyqChapterSchema.index(
  { syllabusId: 1, slug: 1 },
  { unique: true, name: 'pyq_chapters_syllabusId_slug_unique' }
);
pyqChapterSchema.index(
  { syllabusId: 1, status: 1, displayOrder: 1 },
  { name: 'pyq_chapters_syllabus_status_order' }
);
pyqChapterSchema.index(
  { examId: 1, subjectId: 1, status: 1 },
  { name: 'pyq_chapters_exam_subject_status' }
);
pyqChapterSchema.index({ parentChapterId: 1 }, { name: 'pyq_chapters_parentChapterId' });

export const PyqChapter: Model<IPyqChapter> =
  mongoose.models[MODEL_NAMES.PyqChapter] ||
  mongoose.model<IPyqChapter>(MODEL_NAMES.PyqChapter, pyqChapterSchema);

/** Alias matching product language ("Chapter"). */
export const Chapter = PyqChapter;
