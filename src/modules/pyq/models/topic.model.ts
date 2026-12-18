import mongoose, { Schema, type HydratedDocument, type Model, type Types } from 'mongoose';
import {
  ACADEMIC_ENTITY_STATUSES,
  AcademicEntityStatus,
} from '../../../constants/pyq.constants';
import { MODEL_NAMES } from '../../shared/constants';

/**
 * Topic / subtopic under a PYQ chapter. Supports nesting via parentTopicId.
 * Questions may map to multiple topics (topicIds on Question).
 */
export interface IPyqTopic {
  examId: Types.ObjectId;
  syllabusId: Types.ObjectId;
  subjectId: Types.ObjectId;
  chapterId: Types.ObjectId;
  parentTopicId?: Types.ObjectId;
  name: string;
  slug: string;
  description?: string;
  displayOrder: number;
  status: AcademicEntityStatus;
  createdBy: Types.ObjectId;
  updatedBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

export type PyqTopicDocument = HydratedDocument<IPyqTopic>;

const pyqTopicSchema = new Schema<IPyqTopic>(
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
    chapterId: {
      type: Schema.Types.ObjectId,
      ref: MODEL_NAMES.PyqChapter,
      required: true,
    },
    parentTopicId: {
      type: Schema.Types.ObjectId,
      ref: MODEL_NAMES.PyqTopic,
    },
    name: { type: String, required: true, trim: true, maxlength: 300 },
    slug: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 300,
    },
    description: { type: String, trim: true, maxlength: 5000 },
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
    collection: 'pyq_topics',
    strict: true,
  }
);

pyqTopicSchema.pre('validate', function preventSelfParent() {
  if (this.parentTopicId && this._id && this.parentTopicId.equals(this._id)) {
    this.invalidate('parentTopicId', 'Topic cannot be its own parent');
  }
});

pyqTopicSchema.index(
  { chapterId: 1, slug: 1 },
  { unique: true, name: 'pyq_topics_chapterId_slug_unique' }
);
pyqTopicSchema.index(
  { chapterId: 1, status: 1, displayOrder: 1 },
  { name: 'pyq_topics_chapter_status_order' }
);
pyqTopicSchema.index(
  { syllabusId: 1, subjectId: 1, status: 1 },
  { name: 'pyq_topics_syllabus_subject_status' }
);
pyqTopicSchema.index({ parentTopicId: 1 }, { name: 'pyq_topics_parentTopicId' });
pyqTopicSchema.index({ examId: 1, status: 1 }, { name: 'pyq_topics_exam_status' });

export const PyqTopic: Model<IPyqTopic> =
  mongoose.models[MODEL_NAMES.PyqTopic] ||
  mongoose.model<IPyqTopic>(MODEL_NAMES.PyqTopic, pyqTopicSchema);

/** Alias matching product language ("Topic"). */
export const Topic = PyqTopic;
