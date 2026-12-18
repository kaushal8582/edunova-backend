import { Router } from 'express';
import { authenticate } from '../../../middleware/authenticate';
import { validateRequest } from '../../../middleware/validateRequest';
import * as ctrl from '../controllers/pyq-paper-v2.controller';
import {
  pyqPaperIdParamsSchema,
  studentListPyqsQuerySchema,
  studentPyqFiltersQuerySchema,
} from '../validators/pyq-paper-v2.validators';

/**
 * Student PYQ browsing, secure inline PDF view & download routes (`/api/v1/pyqs`).
 * Enforces published-only status and strict institution isolation on backend.
 */
const router = Router();
router.use(authenticate);

router.get(
  '/filters',
  validateRequest({ query: studentPyqFiltersQuerySchema }),
  ctrl.studentGetFilters
);
router.get(
  '/',
  validateRequest({ query: studentListPyqsQuerySchema }),
  ctrl.studentListPyqs
);
router.get(
  '/:id',
  validateRequest({ params: pyqPaperIdParamsSchema }),
  ctrl.studentGetPyq
);
router.get(
  '/:id/view',
  validateRequest({ params: pyqPaperIdParamsSchema }),
  ctrl.studentViewPyq
);
router.get(
  '/:id/download',
  validateRequest({ params: pyqPaperIdParamsSchema }),
  ctrl.studentDownloadPyq
);

export default router;
