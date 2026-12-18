import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { authenticate } from '../../../middleware/authenticate';
import { validateRequest } from '../../../middleware/validateRequest';
import { ApiError } from '../../../utils/ApiError';
import * as ctrl from '../controllers/student-quiz.controller';
import {
  attemptAnswerParamsSchema,
  attemptIdParamsSchema,
  getAttemptQuerySchema,
  leaderboardQuerySchema,
  listStudentQuizSetsQuerySchema,
  quizSetIdParamsSchema,
  saveQuizAnswerBodySchema,
  startQuizAttemptBodySchema,
} from '../validators/quiz.validators';

const router = Router();
router.use(authenticate);

const attemptWriteLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: process.env.NODE_ENV === 'test' ? 10_000 : 120,
  standardHeaders: true,
  legacyHeaders: false,
  handler: () => {
    throw ApiError.tooManyRequests('Too many quiz requests. Please slow down.');
  },
});

router.get(
  '/quiz-sets',
  validateRequest({ query: listStudentQuizSetsQuerySchema }),
  ctrl.listStudentQuizSets
);

router.get(
  '/quiz-sets/:setId',
  validateRequest({ params: quizSetIdParamsSchema }),
  ctrl.getStudentQuizSetDetail
);

router.post(
  '/quiz-sets/:setId/join',
  attemptWriteLimiter,
  validateRequest({ params: quizSetIdParamsSchema }),
  ctrl.joinQuizSet
);

router.post(
  '/quiz-sets/:setId/start',
  attemptWriteLimiter,
  validateRequest({ params: quizSetIdParamsSchema, body: startQuizAttemptBodySchema }),
  ctrl.startQuizAttempt
);

router.get(
  '/quiz-sets/:setId/leaderboard',
  validateRequest({ params: quizSetIdParamsSchema, query: leaderboardQuerySchema }),
  ctrl.getSetLeaderboard
);

router.get(
  '/quiz-leaderboard',
  validateRequest({ query: leaderboardQuerySchema }),
  ctrl.getScopedLeaderboard
);

router.get(
  '/quiz-attempts/:attemptId',
  validateRequest({ params: attemptIdParamsSchema, query: getAttemptQuerySchema }),
  ctrl.getQuizAttempt
);

router.put(
  '/quiz-attempts/:attemptId/answers/:questionId',
  attemptWriteLimiter,
  validateRequest({ params: attemptAnswerParamsSchema, body: saveQuizAnswerBodySchema }),
  ctrl.saveQuizAnswer
);

router.post(
  '/quiz-attempts/:attemptId/submit',
  attemptWriteLimiter,
  validateRequest({ params: attemptIdParamsSchema }),
  ctrl.submitQuizAttempt
);

router.get(
  '/quiz-attempts/:attemptId/result',
  validateRequest({ params: attemptIdParamsSchema, query: getAttemptQuerySchema }),
  ctrl.getQuizResult
);

export default router;
