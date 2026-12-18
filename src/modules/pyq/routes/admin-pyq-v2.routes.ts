import { Router, type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import { getEnv } from '../../../config/env';
import { Permission } from '../../../constants/permissions';
import { authenticate } from '../../../middleware/authenticate';
import { authorize } from '../../../middleware/authorize';
import { validateRequest } from '../../../middleware/validateRequest';
import { ApiError } from '../../../utils/ApiError';
import * as ctrl from '../controllers/pyq-paper-v2.controller';
import {
  adminListPyqsQuerySchema,
  publishPyqPaperBodySchema,
  pyqPaperIdParamsSchema,
  updatePyqPaperSchema,
  uploadPyqPaperSchema,
} from '../validators/pyq-paper-v2.validators';

const router = Router();
router.use(authenticate);

const read = authorize(Permission.PYQ_QUESTION_READ);
const write = authorize(Permission.PYQ_QUESTION_WRITE);
const publish = authorize(Permission.PYQ_QUESTION_PUBLISH);

function singlePdfUpload(req: Request, res: Response, next: NextFunction) {
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: getEnv().MAX_PDF_BYTES, files: 1 },
  }).single('file');

  upload(req, res, (err: unknown) => {
    if (!err) return next();
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return next(ApiError.badRequest('PDF file exceeds maximum allowed size'));
      }
      return next(ApiError.badRequest(err.message));
    }
    return next(err);
  });
}

function optionalSinglePdfUpload(req: Request, res: Response, next: NextFunction) {
  if (req.is('multipart/form-data')) {
    return singlePdfUpload(req, res, next);
  }
  return next();
}

router.post(
  '/pyqs/upload',
  write,
  singlePdfUpload,
  validateRequest({ body: uploadPyqPaperSchema }),
  ctrl.uploadPyq
);

router.get(
  '/pyqs',
  read,
  validateRequest({ query: adminListPyqsQuerySchema }),
  ctrl.adminListPyqs
);

router.get(
  '/pyqs/:id',
  read,
  validateRequest({ params: pyqPaperIdParamsSchema }),
  ctrl.adminGetPyq
);

router.patch(
  '/pyqs/:id',
  write,
  optionalSinglePdfUpload,
  validateRequest({ params: pyqPaperIdParamsSchema, body: updatePyqPaperSchema }),
  ctrl.adminUpdatePyq
);

router.patch(
  '/pyqs/:id/publish',
  publish,
  validateRequest({ params: pyqPaperIdParamsSchema, body: publishPyqPaperBodySchema }),
  ctrl.adminPublishPyq
);

router.patch(
  '/pyqs/:id/archive',
  write,
  validateRequest({ params: pyqPaperIdParamsSchema }),
  ctrl.adminArchivePyq
);

router.get(
  '/pyqs/:id/view',
  read,
  validateRequest({ params: pyqPaperIdParamsSchema }),
  ctrl.adminViewPyq
);

export default router;
