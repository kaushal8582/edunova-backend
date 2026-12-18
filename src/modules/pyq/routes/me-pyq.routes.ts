import { Router } from 'express';
import { authenticate } from '../../../middleware/authenticate';
import { validateRequest } from '../../../middleware/validateRequest';
import * as ctrl from '../controllers/me-pyq.controller';
import {
  createBookmarkSchema,
  createReportSchema,
  historyQuerySchema,
  meQuestionIdParamsSchema,
  weakTopicsQuerySchema,
} from '../validators/me-pyq.validators';

/**
 * Student personal PYQ routes under `/api/v1/me`.
 * Bookmarks live at `/me/pyq/bookmarks` to avoid colliding with ebook
 * `/me/bookmarks/:bookmarkId`.
 */
const router = Router();
router.use(authenticate);

router.post(
  '/pyq/bookmarks',
  validateRequest({ body: createBookmarkSchema }),
  ctrl.addBookmark
);
router.get('/pyq/bookmarks', ctrl.listBookmarks);
router.delete(
  '/pyq/bookmarks/:questionId',
  validateRequest({ params: meQuestionIdParamsSchema }),
  ctrl.removeBookmark
);

router.post(
  '/questions/:questionId/report',
  validateRequest({ params: meQuestionIdParamsSchema, body: createReportSchema }),
  ctrl.reportQuestion
);

router.get('/pyq/performance', ctrl.getPerformance);
router.get(
  '/pyq/weak-topics',
  validateRequest({ query: weakTopicsQuerySchema }),
  ctrl.getWeakTopics
);
router.get(
  '/pyq/history',
  validateRequest({ query: historyQuerySchema }),
  ctrl.getHistory
);

export default router;
