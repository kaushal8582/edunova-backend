import { asyncHandler } from '../../../utils/asyncHandler';
import { sendSuccess } from '../../../utils/ApiResponse';
import * as notifSvc from '../services/in-app-notification.service';

export const listNotifications = asyncHandler(async (req, res) => {
  const q = req.query as { page?: string; limit?: string; unreadOnly?: string };
  const data = await notifSvc.listInAppNotifications(req.user!.id, {
    page: q.page ? Number(q.page) : 1,
    limit: q.limit ? Number(q.limit) : 20,
    unreadOnly: q.unreadOnly === 'true' || q.unreadOnly === '1',
  });
  sendSuccess(res, 200, 'Notifications fetched', data);
});

export const getUnreadCount = asyncHandler(async (req, res) => {
  const data = await notifSvc.getUnreadNotificationCount(req.user!.id);
  sendSuccess(res, 200, 'Unread count fetched', data);
});

export const markNotificationRead = asyncHandler(async (req, res) => {
  const data = await notifSvc.markNotificationRead(
    req.user!.id,
    String(req.params.notificationId)
  );
  sendSuccess(res, 200, 'Notification marked read', data);
});

export const markAllNotificationsRead = asyncHandler(async (req, res) => {
  const data = await notifSvc.markAllNotificationsRead(req.user!.id);
  sendSuccess(res, 200, 'All notifications marked read', data);
});
