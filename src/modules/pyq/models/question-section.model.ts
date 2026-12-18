import mongoose, { Schema, type HydratedDocument, type Model, type Types } from 'mongoose';
import { MODEL_NAMES } from '../../shared/constants';

/**
 * Section within a question paper (e.g. Section A / Physics).
 * Supports per-section marking schemes and ordered questionIds.
 */
export interface IQuestionSection {
  paperId: Types.ObjectId;
  title: string;
  sectionCode?: string;
  instructions?: string;
  displayOrder: number;
  marksPerQuestion?: number;
  negativeMarks?: number;
  questionIds: Types.ObjectId[];
  createdAt: Date;
  updatedAt: Date;
}

export type QuestionSectionDocument = HydratedDocument<IQuestionSection>;

const questionSectionSchema = new Schema<IQuestionSection>(
  {
    paperId: {
      type: Schema.Types.ObjectId,
      ref: MODEL_NAMES.QuestionPaper,
      required: true,
    },
    title: { type: String, required: true, trim: true, maxlength: 300 },
    sectionCode: { type: String, trim: true, maxlength: 64 },
    instructions: { type: String, trim: true, maxlength: 10_000 },
    displayOrder: { type: Number, required: true, default: 0, min: 0 },
    marksPerQuestion: { type: Number, min: 0 },
    negativeMarks: { type: Number, min: 0 },
    questionIds: {
      type: [{ type: Schema.Types.ObjectId, ref: MODEL_NAMES.Question }],
      default: [],
    },
  },
  {
    timestamps: true,
    collection: 'pyq_question_sections',
    strict: true,
  }
);

questionSectionSchema.index(
  { paperId: 1, displayOrder: 1 },
  { name: 'pyq_sections_paperId_displayOrder' }
);
questionSectionSchema.index(
  { paperId: 1, sectionCode: 1 },
  {
    unique: true,
    partialFilterExpression: { sectionCode: { $type: 'string' } },
    name: 'pyq_sections_paperId_sectionCode_unique',
  }
);

export const QuestionSection: Model<IQuestionSection> =
  mongoose.models[MODEL_NAMES.QuestionSection] ||
  mongoose.model<IQuestionSection>(MODEL_NAMES.QuestionSection, questionSectionSchema);
