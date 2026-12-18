import { Schema, type Types } from 'mongoose';
import {
  QUESTION_ASSET_KINDS,
  QUESTION_CONTENT_FORMATS,
  QuestionAssetKind,
  QuestionContentFormat,
} from '../../../constants/pyq.constants';

/** Inline asset reference inside question/option/solution rich content. */
export interface IContentAssetRef {
  assetId: Types.ObjectId;
  type: QuestionAssetKind;
  storageKey: string;
  altText?: string;
}

export interface IRichContent {
  format: QuestionContentFormat;
  text: string;
  assets: IContentAssetRef[];
}

export const contentAssetRefSchema = new Schema<IContentAssetRef>(
  {
    assetId: { type: Schema.Types.ObjectId, required: true },
    type: { type: String, enum: QUESTION_ASSET_KINDS, required: true },
    storageKey: { type: String, required: true, trim: true, maxlength: 512 },
    altText: { type: String, trim: true, maxlength: 500 },
  },
  { _id: false, strict: true }
);

export const richContentSchema = new Schema<IRichContent>(
  {
    format: {
      type: String,
      enum: QUESTION_CONTENT_FORMATS,
      required: true,
      default: QuestionContentFormat.RICH_TEXT,
    },
    text: { type: String, required: true, maxlength: 100_000 },
    assets: { type: [contentAssetRefSchema], default: [] },
  },
  { _id: false, strict: true }
);
