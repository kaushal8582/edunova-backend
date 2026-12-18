import { Router } from 'express';
import { authenticate } from '../../../middleware/authenticate';
import { validateRequest } from '../../../middleware/validateRequest';
import * as ctrl from '../controllers/practice.controller';
import {
  createPracticeSessionSchema,
  practiceQuestionIdParamsSchema,
  saveAnswerSchema,
  sessionAnswerParamsSchema,
  sessionIdParamsSchema,
} from '../validators/practice.validators';

const router = Router();
router.use(authenticate);

router.post(
  '/sessions',
  validateRequest({ body: createPracticeSessionSchema }),
  ctrl.createSession
);
router.get(
  '/sessions/:sessionId',
  validateRequest({ params: sessionIdParamsSchema }),
  ctrl.getSession
);
router.patch(
  '/sessions/:sessionId/answers/:questionId',
  validateRequest({ params: sessionAnswerParamsSchema, body: saveAnswerSchema }),
  ctrl.saveAnswer
);
router.post(
  '/sessions/:sessionId/submit',
  validateRequest({ params: sessionIdParamsSchema }),
  ctrl.submitSession
);
router.get(
  '/sessions/:sessionId/result',
  validateRequest({ params: sessionIdParamsSchema }),
  ctrl.getResult
);
router.post(
  '/questions/:questionId/generate-similar',
  validateRequest({ params: practiceQuestionIdParamsSchema }),
  ctrl.generateSimilar
);

export default router;
