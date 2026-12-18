import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../../middleware/authenticate';
import { validateRequest } from '../../../middleware/validateRequest';
import * as ctrl from '../controllers/notification.controller';

const objectIdSchema = z
  .string()
  .trim()
  .regex(/^[a-fA-F0-9]{24}$/, 'Must be a valid ObjectId');

const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(50).optional(),
  unreadOnly: z
    .union([z.literal('true'), z.literal('false'), z.literal('1'), z.literal('0')])
    .optional(),
});

const notificationIdParamsSchema = z.object({
  notificationId: objectIdSchema,
});

const router = Router();
router.use(authenticate);

router.get('/notifications', validateRequest({ query: listQuerySchema }), ctrl.listNotifications);
router.get('/notifications/unread-count', ctrl.getUnreadCount);
router.post('/notifications/read-all', ctrl.markAllNotificationsRead);
router.post(
  '/notifications/:notificationId/read',
  validateRequest({ params: notificationIdParamsSchema }),
  ctrl.markNotificationRead
);

export default router;