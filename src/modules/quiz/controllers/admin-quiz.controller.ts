import { asyncHandler } from '../../../utils/asyncHandler';
import { sendSuccess } from '../../../utils/ApiResponse';
import { ApiError } from '../../../utils/ApiError';
import * as setSvc from '../services/admin-quiz-set.service';
import * as qSvc from '../services/admin-quiz-question.service';
import * as analyticsSvc from '../services/quiz-analytics.service';
import * as lbSvc from '../services/quiz-leaderboard.service';

export const createQuizSet = asyncHandler(async (req, res) => {
  const data = await setSvc.createQuizSet(req.body, req.user!.id);
  sendSuccess(res, 201, 'Quiz set created', data);
});

export const listQuizSets = asyncHandler(async (req, res) => {
  const data = await setSvc.listAdminQuizSets(req.query as Record<string, unknown>);
  sendSuccess(res, 200, 'Quiz sets fetched', data);
});

export const getQuizSet = asyncHandler(async (req, res) => {
  const data = await setSvc.getAdminQuizSetById(String(req.params.setId));
  sendSuccess(res, 200, 'Quiz set fetched', data);
});

export const updateQuizSet = asyncHandler(async (req, res) => {
  const data = await setSvc.updateQuizSet(String(req.params.setId), req.body, req.user!.id);
  sendSuccess(res, 200, 'Quiz set updated', data);
});

export const publishQuizSet = asyncHandler(async (req, res) => {
  const data = await setSvc.publishQuizSet(String(req.params.setId), req.user!.id);
  sendSuccess(res, 200, 'Quiz set published', data);
});

export const unpublishQuizSet = asyncHandler(async (req, res) => {
  const data = await setSvc.unpublishQuizSet(String(req.params.setId), req.user!.id);
  sendSuccess(res, 200, 'Quiz set unpublished', data);
});

export const archiveQuizSet = asyncHandler(async (req, res) => {
  const data = await setSvc.archiveQuizSet(String(req.params.setId), req.user!.id);
  sendSuccess(res, 200, 'Quiz set archived', data);
});

export const deleteQuizSet = asyncHandler(async (req, res) => {
  const data = await setSvc.deleteQuizSet(String(req.params.setId));
  sendSuccess(res, 200, 'Quiz set deleted', data);
});

export const previewQuizSet = asyncHandler(async (req, res) => {
  const data = await setSvc.getAdminQuizSetPreview(String(req.params.setId));
  sendSuccess(res, 200, 'Quiz set preview fetched', data);
});

// ─── Questions ───────────────────────────────────────────────────────────────

export const listQuestions = asyncHandler(async (req, res) => {
  const data = await qSvc.listAdminQuizQuestions(String(req.params.setId));
  sendSuccess(res, 200, 'Questions fetched', data);
});

export const createQuestion = asyncHandler(async (req, res) => {
  const data = await qSvc.createAdminQuizQuestion(String(req.params.setId), req.body, req.user!.id);
  sendSuccess(res, 201, 'Question created', data);
});

export const updateQuestion = asyncHandler(async (req, res) => {
  const data = await qSvc.updateAdminQuizQuestion(
    String(req.params.setId),
    String(req.params.questionId),
    req.body,
    req.user!.id
  );
  sendSuccess(res, 200, 'Question updated', data);
});

export const duplicateQuestion = asyncHandler(async (req, res) => {
  const data = await qSvc.duplicateAdminQuizQuestion(
    String(req.params.setId),
    String(req.params.questionId),
    req.user!.id
  );
  sendSuccess(res, 201, 'Question duplicated', data);
});

export const reorderQuestions = asyncHandler(async (req, res) => {
  const data = await qSvc.reorderAdminQuizQuestions(
    String(req.params.setId),
    req.body.orderedQuestionIds,
    req.user!.id
  );
  sendSuccess(res, 200, 'Questions reordered', data);
});

export const deleteQuestion = asyncHandler(async (req, res) => {
  const data = await qSvc.deleteAdminQuizQuestion(
    String(req.params.setId),
    String(req.params.questionId)
  );
  sendSuccess(res, 200, 'Question deleted', data);
});

// ─── Question / Option / Explanation Images ──────────────────────────────────

export const uploadQuestionImage = asyncHandler(async (req, res) => {
  if (!req.file) throw ApiError.badRequest('Image file is required');
  const data = await qSvc.uploadQuestionImageAsset({
    quizSetId: String(req.params.setId),
    questionId: String(req.params.questionId),
    target: 'question',
    file: req.file,
    userId: req.user!.id,
  });
  sendSuccess(res, 200, 'Question image uploaded', data);
});

export const removeQuestionImage = asyncHandler(async (req, res) => {
  const data = await qSvc.removeQuestionImageAsset({
    quizSetId: String(req.params.setId),
    questionId: String(req.params.questionId),
    target: 'question',
    userId: req.user!.id,
  });
  sendSuccess(res, 200, 'Question image removed', data);
});

export const uploadExplanationImage = asyncHandler(async (req, res) => {
  if (!req.file) throw ApiError.badRequest('Image file is required');
  const data = await qSvc.uploadQuestionImageAsset({
    quizSetId: String(req.params.setId),
    questionId: String(req.params.questionId),
    target: 'explanation',
    file: req.file,
    userId: req.user!.id,
  });
  sendSuccess(res, 200, 'Explanation image uploaded', data);
});

export const removeExplanationImage = asyncHandler(async (req, res) => {
  const data = await qSvc.removeQuestionImageAsset({
    quizSetId: String(req.params.setId),
    questionId: String(req.params.questionId),
    target: 'explanation',
    userId: req.user!.id,
  });
  sendSuccess(res, 200, 'Explanation image removed', data);
});

export const uploadOptionImage = asyncHandler(async (req, res) => {
  if (!req.file) throw ApiError.badRequest('Image file is required');
  const data = await qSvc.uploadOptionImageAsset({
    quizSetId: String(req.params.setId),
    questionId: String(req.params.questionId),
    optionId: String(req.params.optionId),
    file: req.file,
    userId: req.user!.id,
  });
  sendSuccess(res, 200, 'Option image uploaded', data);
});

export const removeOptionImage = asyncHandler(async (req, res) => {
  const data = await qSvc.removeOptionImageAsset({
    quizSetId: String(req.params.setId),
    questionId: String(req.params.questionId),
    optionId: String(req.params.optionId),
    userId: req.user!.id,
  });
  sendSuccess(res, 200, 'Option image removed', data);
});

// ─── Attempts, Analytics & Leaderboard ───────────────────────────────────────

export const listAttempts = asyncHandler(async (req, res) => {
  const data = await analyticsSvc.listAdminQuizAttempts(
    String(req.params.setId),
    req.query as Record<string, unknown>
  );
  sendSuccess(res, 200, 'Quiz attempts fetched', data);
});

export const getAttemptDetail = asyncHandler(async (req, res) => {
  const data = await analyticsSvc.getAdminAttemptDetail(String(req.params.attemptId));
  sendSuccess(res, 200, 'Quiz attempt detail fetched', data);
});

export const getSetAnalytics = asyncHandler(async (req, res) => {
  const data = await analyticsSvc.getAdminQuizSetAnalytics(String(req.params.setId));
  sendSuccess(res, 200, 'Quiz set analytics fetched', data);
});

export const getSetLeaderboard = asyncHandler(async (req, res) => {
  const q = req.query as { page?: number; limit?: number };
  const data = await lbSvc.getSetLeaderboard({
    quizSetId: String(req.params.setId),
    page: q.page ? Number(q.page) : 1,
    limit: q.limit ? Number(q.limit) : 20,
    includeUnpublished: true,
  });
  sendSuccess(res, 200, 'Quiz set leaderboard fetched', data);
});
