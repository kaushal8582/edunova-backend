import { Router } from 'express';
import { authenticate } from '../../../middleware/authenticate';
import { validateRequest } from '../../../middleware/validateRequest';
import * as ctrl from '../controllers/viewer-pyq.controller';
import {
  viewerAcademicLevelsQuerySchema,
  viewerChaptersQuerySchema,
  viewerExamsQuerySchema,
  viewerPaperIdParamsSchema,
  viewerPapersQuerySchema,
  viewerQuestionIdParamsSchema,
  viewerQuestionsQuerySchema,
  viewerSubjectsQuerySchema,
  viewerSyllabiQuerySchema,
  viewerTopicsQuerySchema,
} from '../validators/viewer-pyq.validators';

/**
 * Student PYQ catalogue — published content only; no answer keys.
 * Requires login (VIEWER+). Practice/attempts land in Stage 7.
 */
const router = Router();
router.use(authenticate);

router.get('/exams', validateRequest({ query: viewerExamsQuerySchema }), ctrl.listExams);
router.get(
  '/academic-levels',
  validateRequest({ query: viewerAcademicLevelsQuerySchema }),
  ctrl.listAcademicLevels
);
router.get(
  '/subjects',
  validateRequest({ query: viewerSubjectsQuerySchema }),
  ctrl.listSubjects
);
router.get('/syllabi', validateRequest({ query: viewerSyllabiQuerySchema }), ctrl.listSyllabi);
router.get(
  '/chapters',
  validateRequest({ query: viewerChaptersQuerySchema }),
  ctrl.listChapters
);
router.get('/topics', validateRequest({ query: viewerTopicsQuerySchema }), ctrl.listTopics);
router.get('/papers', validateRequest({ query: viewerPapersQuerySchema }), ctrl.listPapers);
router.get(
  '/papers/:paperId',
  validateRequest({ params: viewerPaperIdParamsSchema }),
  ctrl.getPaper
);
router.get(
  '/questions',
  validateRequest({ query: viewerQuestionsQuerySchema }),
  ctrl.listQuestions
);
router.get(
  '/questions/:questionId',
  validateRequest({ params: viewerQuestionIdParamsSchema }),
  ctrl.getQuestion
);

export default router;
