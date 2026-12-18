import { Types } from 'mongoose';
import { ApiError } from '../../../utils/ApiError';
import {
  InAppNotification,
  InAppNotificationChannel,
  InAppNotificationType,
  type IInAppNotification,
} from '../models/in-app-notification.model';

export interface CreateInAppNotificationInput {
  userId: string | Types.ObjectId;
  type: InAppNotificationType;
  title: string;
  body: string;
  data?: Record<string, unknown>;
  dedupeKey: string;
}

function serializeNotification(doc: IInAppNotification | Record<string, unknown>) {
  const d = doc as IInAppNotification;
  return {
    id: String(d._id),
    type: d.type,
    title: d.title,
    body: d.body,
    data: d.data ?? {},
    channel: d.channel ?? InAppNotificationChannel.IN_APP,
    readAt: d.readAt ? new Date(d.readAt).toISOString() : null,
    createdAt: d.createdAt ? new Date(d.createdAt).toISOString() : new Date().toISOString(),
  };
}

/**
 * Idempotent create — duplicate dedupeKey for the same user is a no-op.
 * Ready for future PUSH/EMAIL fan-out from the same call site.
 */
export async function createInAppNotification(
  input: CreateInAppNotificationInput
): Promise<{ created: boolean; notification: ReturnType<typeof serializeNotification> | null }> {
  try {
    const doc = await InAppNotification.create({
      userId: new Types.ObjectId(String(input.userId)),
      type: input.type,
      title: input.title,
      body: input.body,
      data: input.data ?? {},
      dedupeKey: input.dedupeKey,
      channel: InAppNotificationChannel.IN_APP,
    });
    return { created: true, notification: serializeNotification(doc) };
  } catch (err) {
    const mongoErr = err as { code?: number };
    if (mongoErr?.code === 11000) {
      return { created: false, notification: null };
    }
    throw err;
  }
}

export async function listInAppNotifications(
  userId: string,
  query: { page?: number; limit?: number; unreadOnly?: boolean }
) {
  const page = Math.max(1, query.page ?? 1);
  const limit = Math.min(50, Math.max(1, query.limit ?? 20));
  const filter: Record<string, unknown> = {
    userId: new Types.ObjectId(userId),
  };
  if (query.unreadOnly) filter.readAt = null;

  const [docs, total, unreadCount] = await Promise.all([
    InAppNotification.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    InAppNotification.countDocuments(filter),
    InAppNotification.countDocuments({
      userId: new Types.ObjectId(userId),
      readAt: null,
    }),
  ]);

  return {
    items: docs.map((d) => serializeNotification(d)),
    unreadCount,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

export async function getUnreadNotificationCount(userId: string) {
  const unreadCount = await InAppNotification.countDocuments({
    userId: new Types.ObjectId(userId),
    readAt: null,
  });
  return { unreadCount };
}

export async function markNotificationRead(userId: string, notificationId: string) {
  const doc = await InAppNotification.findOne({
    _id: notificationId,
    userId: new Types.ObjectId(userId),
  });
  if (!doc) throw ApiError.notFound('Notification not found');
  if (!doc.readAt) {
    doc.readAt = new Date();
    await doc.save();
  }
  return serializeNotification(doc);
}

export async function markAllNotificationsRead(userId: string) {
  const result = await InAppNotification.updateMany(
    { userId: new Types.ObjectId(userId), readAt: null },
    { $set: { readAt: new Date() } }
  );
  return { updated: result.modifiedCount };
}
