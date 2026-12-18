import mongoose, { Schema, type HydratedDocument, type Model, type Types } from 'mongoose';
import {
  QUESTION_ASSET_TYPES,
  QuestionAssetType,
} from '../../../constants/pyq.constants';
import { MODEL_NAMES } from '../../shared/constants';

/**
 * Binary assets for questions/solutions live in R2/S3; this stores metadata only.
 */
export interface IQuestionAsset {
  questionId: Types.ObjectId;
  assetType: QuestionAssetType;
  storageKey: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  width?: number;
  height?: number;
  uploadedBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

export type QuestionAssetDocument = HydratedDocument<IQuestionAsset>;

const questionAssetSchema = new Schema<IQuestionAsset>(
  {
    questionId: {
      type: Schema.Types.ObjectId,
      ref: MODEL_NAMES.Question,
      required: true,
    },
    assetType: {
      type: String,
      enum: QUESTION_ASSET_TYPES,
      required: true,
    },
    storageKey: { type: String, required: true, trim: true, maxlength: 512 },
    fileName: { type: String, required: true, trim: true, maxlength: 500 },
    mimeType: { type: String, required: true, trim: true, maxlength: 128 },
    sizeBytes: { type: Number, required: true, min: 0 },
    width: { type: Number, min: 1 },
    height: { type: Number, min: 1 },
    uploadedBy: {
      type: Schema.Types.ObjectId,
      ref: MODEL_NAMES.User,
      required: true,
    },
  },
  {
    timestamps: true,
    collection: 'pyq_question_assets',
    strict: true,
  }
);

questionAssetSchema.index(
  { questionId: 1, createdAt: -1 },
  { name: 'pyq_question_assets_questionId_createdAt' }
);
questionAssetSchema.index(
  { storageKey: 1 },
  { unique: true, name: 'pyq_question_assets_storageKey_unique' }
);

export const QuestionAsset: Model<IQuestionAsset> =
  mongoose.models[MODEL_NAMES.QuestionAsset] ||
  mongoose.model<IQuestionAsset>(MODEL_NAMES.QuestionAsset, questionAssetSchema);
