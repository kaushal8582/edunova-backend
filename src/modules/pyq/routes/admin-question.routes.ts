import { Router } from 'express';
import { authenticate } from '../../../middleware/authenticate';
import { authorize } from '../../../middleware/authorize';
import { validateRequest } from '../../../middleware/validateRequest';
import { Permission } from '../../../constants/permissions';
import * as paperCtrl from '../controllers/admin-paper.controller';
import * as questionCtrl from '../controllers/admin-question.controller';
import * as importCtrl from '../controllers/admin-import.controller';
import * as reportCtrl from '../controllers/admin-report.controller';
import {
  createPaperSchema,
  createSectionSchema,
  listPapersQuerySchema,
  paperIdParamsSchema,
  sectionParamsSchema,
  updatePaperSchema,
  updateSectionSchema,
} from '../validators/admin-paper.validators';
import {
  createQuestionSchema,
  listQuestionsQuerySchema,
  questionIdParamsSchema,
  rejectQuestionSchema,
  updateQuestionSchema,
  upsertSolutionSchema,
} from '../validators/admin-question.validators';
import {
  completeImportSchema,
  importJobParamsSchema,
  importJobQuestionParamsSchema,
  importPaperParamsSchema,
  importUploadUrlsSchema,
  patchImportQuestionSchema,
  startImportSchema,
} from '../validators/admin-import.validators';
import {
  listReportsQuerySchema,
  reportIdParamsSchema,
  reviewReportSchema,
} from '../validators/admin-report.validators';

const router = Router();
router.use(authenticate);

const read = authorize(Permission.PYQ_QUESTION_READ);
const write = authorize(Permission.PYQ_QUESTION_WRITE);
const publish = authorize(Permission.PYQ_QUESTION_PUBLISH);

// ─── Question papers ────────────────────────────────────────────────────────
router.post(
  '/question-papers',
  write,
  validateRequest({ body: createPaperSchema }),
  paperCtrl.createPaper
);
router.get(
  '/question-papers',
  read,
  validateRequest({ query: listPapersQuerySchema }),
  paperCtrl.listPapers
);
router.get(
  '/question-papers/:paperId',
  read,
  validateRequest({ params: paperIdParamsSchema }),
  paperCtrl.getPaper
);
router.patch(
  '/question-papers/:paperId',
  write,
  validateRequest({ params: paperIdParamsSchema, body: updatePaperSchema }),
  paperCtrl.updatePaper
);
router.post(
  '/question-papers/:paperId/sections',
  write,
  validateRequest({ params: paperIdParamsSchema, body: createSectionSchema }),
  paperCtrl.createSection
);
router.patch(
  '/question-papers/:paperId/sections/:sectionId',
  write,
  validateRequest({ params: sectionParamsSchema, body: updateSectionSchema }),
  paperCtrl.updateSection
);
router.post(
  '/question-papers/:paperId/submit-review',
  write,
  validateRequest({ params: paperIdParamsSchema }),
  paperCtrl.submitPaperReview
);
router.post(
  '/question-papers/:paperId/approve',
  publish,
  validateRequest({ params: paperIdParamsSchema }),
  paperCtrl.approvePaper
);
router.post(
  '/question-papers/:paperId/publish',
  publish,
  validateRequest({ params: paperIdParamsSchema }),
  paperCtrl.publishPaper
);

// ─── Import pipeline ────────────────────────────────────────────────────────
router.post(
  '/question-papers/:paperId/import/upload-urls',
  write,
  validateRequest({ params: importPaperParamsSchema, body: importUploadUrlsSchema }),
  importCtrl.createImportUploadUrls
);
router.post(
  '/question-papers/:paperId/import/complete',
  write,
  validateRequest({ params: importPaperParamsSchema, body: completeImportSchema }),
  importCtrl.completeImportUpload
);
/** Spec alias: POST …/import with pre-uploaded storage keys */
router.post(
  '/question-papers/:paperId/import',
  write,
  validateRequest({ params: importPaperParamsSchema, body: startImportSchema }),
  importCtrl.startImport
);
router.get(
  '/question-imports/:jobId',
  read,
  validateRequest({ params: importJobParamsSchema }),
  importCtrl.getImportJob
);
router.get(
  '/question-imports/:jobId/questions',
  read,
  validateRequest({ params: importJobParamsSchema }),
  importCtrl.listImportJobQuestions
);
router.patch(
  '/question-imports/:jobId/questions/:questionId',
  write,
  validateRequest({
    params: importJobQuestionParamsSchema,
    body: patchImportQuestionSchema,
  }),
  importCtrl.patchImportJobQuestion
);
router.post(
  '/question-imports/:jobId/complete-review',
  write,
  validateRequest({ params: importJobParamsSchema }),
  importCtrl.completeImportReview
);
router.post(
  '/question-imports/:jobId/retry',
  write,
  validateRequest({ params: importJobParamsSchema }),
  importCtrl.retryImportJob
);

// ─── Questions ──────────────────────────────────────────────────────────────
router.post(
  '/questions',
  write,
  validateRequest({ body: createQuestionSchema }),
  questionCtrl.createQuestion
);
router.get(
  '/questions',
  read,
  validateRequest({ query: listQuestionsQuerySchema }),
  questionCtrl.listQuestions
);
router.get(
  '/questions/:questionId',
  read,
  validateRequest({ params: questionIdParamsSchema }),
  questionCtrl.getQuestion
);
router.get(
  '/questions/:questionId/preview',
  read,
  validateRequest({ params: questionIdParamsSchema }),
  questionCtrl.previewQuestion
);
router.patch(
  '/questions/:questionId',
  write,
  validateRequest({ params: questionIdParamsSchema, body: updateQuestionSchema }),
  questionCtrl.updateQuestion
);
router.post(
  '/questions/:questionId/submit-review',
  write,
  validateRequest({ params: questionIdParamsSchema }),
  questionCtrl.submitQuestionReview
);
router.post(
  '/questions/:questionId/approve',
  publish,
  validateRequest({ params: questionIdParamsSchema }),
  questionCtrl.approveQuestion
);
router.post(
  '/questions/:questionId/reject',
  publish,
  validateRequest({ params: questionIdParamsSchema, body: rejectQuestionSchema }),
  questionCtrl.rejectQuestion
);
router.post(
  '/questions/:questionId/publish',
  publish,
  validateRequest({ params: questionIdParamsSchema }),
  questionCtrl.publishQuestion
);
router.post(
  '/questions/:questionId/archive',
  write,
  validateRequest({ params: questionIdParamsSchema }),
  questionCtrl.archiveQuestion
);
router.get(
  '/questions/:questionId/versions',
  read,
  validateRequest({ params: questionIdParamsSchema }),
  questionCtrl.listQuestionVersions
);
router.post(
  '/questions/:questionId/solutions',
  write,
  validateRequest({ params: questionIdParamsSchema, body: upsertSolutionSchema }),
  questionCtrl.upsertSolution
);
router.post(
  '/questions/:questionId/generate-solution',
  write,
  validateRequest({ params: questionIdParamsSchema }),
  questionCtrl.generateSolution
);
router.post(
  '/questions/:questionId/generate-similar',
  write,
  validateRequest({ params: questionIdParamsSchema }),
  questionCtrl.generateSimilar
);

// ─── Question reports (student-filed) ───────────────────────────────────────
router.get(
  '/question-reports',
  read,
  validateRequest({ query: listReportsQuerySchema }),
  reportCtrl.listReports
);
router.patch(
  '/question-reports/:reportId',
  write,
  validateRequest({ params: reportIdParamsSchema, body: reviewReportSchema }),
  reportCtrl.reviewReport
);

export default router;
