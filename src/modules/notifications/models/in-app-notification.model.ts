import { Schema, model, type Document, type Model, type Types } from 'mongoose';

export const InAppNotificationType = {
  QUIZ_START_REMINDER: 'QUIZ_START_REMINDER',
  QUIZ_JOINED: 'QUIZ_JOINED',
  GENERIC: 'GENERIC',
} as const;
export type InAppNotificationType =
  (typeof InAppNotificationType)[keyof typeof InAppNotificationType];
export const IN_APP_NOTIFICATION_TYPES = Object.values(InAppNotificationType);

export const InAppNotificationChannel = {
  IN_APP: 'IN_APP',
  // Future: PUSH, EMAIL
} as const;
export type InAppNotificationChannel =
  (typeof InAppNotificationChannel)[keyof typeof InAppNotificationChannel];

export interface IInAppNotification extends Document {
  userId: Types.ObjectId;
  type: InAppNotificationType;
  title: string;
  body: string;
  /** Opaque deep-link / context payload for the client. */
  data: Record<string, unknown>;
  /** Prevents duplicate sends for the same logical event. */
  dedupeKey: string;
  channel: InAppNotificationChannel;
  readAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const inAppNotificationSchema = new Schema<IInAppNotification>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    type: {
      type: String,
      enum: IN_APP_NOTIFICATION_TYPES,
      required: true,
    },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    body: { type: String, required: true, trim: true, maxlength: 1000 },
    data: { type: Schema.Types.Mixed, default: {} },
    dedupeKey: { type: String, required: true, trim: true, maxlength: 240 },
    channel: {
      type: String,
      enum: Object.values(InAppNotificationChannel),
      default: InAppNotificationChannel.IN_APP,
    },
    readAt: { type: Date, default: null },
  },
  { timestamps: true }
);

inAppNotificationSchema.index({ userId: 1, createdAt: -1 });
inAppNotificationSchema.index({ userId: 1, readAt: 1, createdAt: -1 });
inAppNotificationSchema.index({ userId: 1, dedupeKey: 1 }, { unique: true });

export const InAppNotification: Model<IInAppNotification> =
  (global as unknown as { InAppNotificationModel?: Model<IInAppNotification> })
    .InAppNotificationModel ||
  model<IInAppNotification>('InAppNotification', inAppNotificationSchema);

(global as unknown as { InAppNotificationModel?: Model<IInAppNotification> }).InAppNotificationModel =
  InAppNotification;
