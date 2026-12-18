import { Router, type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import { getEnv } from '../../../config/env';
import { Permission } from '../../../constants/permissions';
import { authenticate } from '../../../middleware/authenticate';
import { authorize } from '../../../middleware/authorize';
import { validateRequest } from '../../../middleware/validateRequest';
import { ApiError } from '../../../utils/ApiError';
import * as ctrl from '../controllers/admin-quiz.controller';
import {
  attemptIdParamsSchema,
  createQuizQuestionSchema,
  createQuizSetSchema,
  leaderboardQuerySchema,
  listAdminAttemptsQuerySchema,
  listAdminQuizSetsQuerySchema,
  quizOptionImageParamsSchema,
  quizQuestionParamsSchema,
  quizSetIdParamsSchema,
  reorderQuizQuestionsSchema,
  updateQuizQuestionSchema,
  updateQuizSetSchema,
} from '../validators/quiz.validators';

const router = Router();
router.use(authenticate);

const read = authorize(Permission.QUIZ_READ);
const write = authorize(Permission.QUIZ_WRITE);
const publish = authorize(Permission.QUIZ_PUBLISH);
const del = authorize(Permission.QUIZ_DELETE);

function singleImageUpload(req: Request, res: Response, next: NextFunction) {
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: getEnv().MAX_QUIZ_IMAGE_BYTES, files: 1 },
  }).single('file');

  upload(req, res, (err: unknown) => {
    if (!err) return next();
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return next(ApiError.badRequest('Image exceeds maximum allowed size'));
      }
      return next(ApiError.badRequest(err.message));
    }
    return next(err);
  });
}

// ─── Quiz Sets ───────────────────────────────────────────────────────────────

router.post('/quiz-sets', write, validateRequest({ body: createQuizSetSchema }), ctrl.createQuizSet);

router.get(
  '/quiz-sets',
  read,
  validateRequest({ query: listAdminQuizSetsQuerySchema }),
  ctrl.listQuizSets
);

router.get(
  '/quiz-sets/:setId',
  read,
  validateRequest({ params: quizSetIdParamsSchema }),
  ctrl.getQuizSet
);

router.patch(
  '/quiz-sets/:setId',
  write,
  validateRequest({ params: quizSetIdParamsSchema, body: updateQuizSetSchema }),
  ctrl.updateQuizSet
);

router.post(
  '/quiz-sets/:setId/publish',
  publish,
  validateRequest({ params: quizSetIdParamsSchema }),
  ctrl.publishQuizSet
);

router.post(
  '/quiz-sets/:setId/unpublish',
  publish,
  validateRequest({ params: quizSetIdParamsSchema }),
  ctrl.unpublishQuizSet
);

router.post(
  '/quiz-sets/:setId/archive',
  write,
  validateRequest({ params: quizSetIdParamsSchema }),
  ctrl.archiveQuizSet
);

router.delete(
  '/quiz-sets/:setId',
  del,
  validateRequest({ params: quizSetIdParamsSchema }),
  ctrl.deleteQuizSet
);

router.get(
  '/quiz-sets/:setId/preview',
  read,
  validateRequest({ params: quizSetIdParamsSchema }),
  ctrl.previewQuizSet
);

// ─── Questions ───────────────────────────────────────────────────────────────

router.get(
  '/quiz-sets/:setId/questions',
  read,
  validateRequest({ params: quizSetIdParamsSchema }),
  ctrl.listQuestions
);

router.post(
  '/quiz-sets/:setId/questions',
  write,
  validateRequest({ params: quizSetIdParamsSchema, body: createQuizQuestionSchema }),
  ctrl.createQuestion
);

router.put(
  '/quiz-sets/:setId/questions/reorder',
  write,
  validateRequest({ params: quizSetIdParamsSchema, body: reorderQuizQuestionsSchema }),
  ctrl.reorderQuestions
);

router.patch(
  '/quiz-sets/:setId/questions/:questionId',
  write,
  validateRequest({ params: quizQuestionParamsSchema, body: updateQuizQuestionSchema }),
  ctrl.updateQuestion
);

router.post(
  '/quiz-sets/:setId/questions/:questionId/duplicate',
  write,
  validateRequest({ params: quizQuestionParamsSchema }),
  ctrl.duplicateQuestion
);

router.delete(
  '/quiz-sets/:setId/questions/:questionId',
  write,
  validateRequest({ params: quizQuestionParamsSchema }),
  ctrl.deleteQuestion
);

// ─── Image uploads (question / explanation / option) ─────────────────────────

router.post(
  '/quiz-sets/:setId/questions/:questionId/image',
  write,
  validateRequest({ params: quizQuestionParamsSchema }),
  singleImageUpload,
  ctrl.uploadQuestionImage
);

router.delete(
  '/quiz-sets/:setId/questions/:questionId/image',
  write,
  validateRequest({ params: quizQuestionParamsSchema }),
  ctrl.removeQuestionImage
);

router.post(
  '/quiz-sets/:setId/questions/:questionId/explanation-image',
  write,
  validateRequest({ params: quizQuestionParamsSchema }),
  singleImageUpload,
  ctrl.uploadExplanationImage
);

router.delete(
  '/quiz-sets/:setId/questions/:questionId/explanation-image',
  write,
  validateRequest({ params: quizQuestionParamsSchema }),
  ctrl.removeExplanationImage
);

router.post(
  '/quiz-sets/:setId/questions/:questionId/options/:optionId/image',
  write,
  validateRequest({ params: quizOptionImageParamsSchema }),
  singleImageUpload,
  ctrl.uploadOptionImage
);

router.delete(
  '/quiz-sets/:setId/questions/:questionId/options/:optionId/image',
  write,
  validateRequest({ params: quizOptionImageParamsSchema }),
  ctrl.removeOptionImage
);

// ─── Attempts, Analytics & Leaderboard ───────────────────────────────────────

router.get(
  '/quiz-sets/:setId/attempts',
  read,
  validateRequest({ params: quizSetIdParamsSchema, query: listAdminAttemptsQuerySchema }),
  ctrl.listAttempts
);

router.get(
  '/quiz-attempts/:attemptId',
  read,
  validateRequest({ params: attemptIdParamsSchema }),
  ctrl.getAttemptDetail
);

router.get(
  '/quiz-sets/:setId/analytics',
  read,
  validateRequest({ params: quizSetIdParamsSchema }),
  ctrl.getSetAnalytics
);

router.get(
  '/quiz-sets/:setId/leaderboard',
  read,
  validateRequest({ params: quizSetIdParamsSchema, query: leaderboardQuerySchema }),
  ctrl.getSetLeaderboard
);

export default router;
