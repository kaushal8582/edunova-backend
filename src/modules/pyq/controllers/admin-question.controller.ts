import type { Request } from 'express';
import { asyncHandler } from '../../../utils/asyncHandler';
import { sendSuccess } from '../../../utils/ApiResponse';
import { ApiError } from '../../../utils/ApiError';
import { getClientIp, getUserAgent } from '../../../utils/client';
import * as questionService from '../services/admin-question.service';
import type {
  CreateQuestionInput,
  ListQuestionsQuery,
  RejectQuestionInput,
  UpdateQuestionInput,
  UpsertSolutionInput,
} from '../validators/admin-question.validators';

function audit(req: Request) {
  return {
    adminId: req.user!.id,
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  };
}

export const createQuestion = asyncHandler(async (req, res) => {
  const data = await questionService.createQuestion({
    ...audit(req),
    input: req.body as CreateQuestionInput,
  });
  return sendSuccess(res, 201, 'Question created', data);
});

export const listQuestions = asyncHandler(async (req, res) => {
  const data = await questionService.listQuestions(req.query as unknown as ListQuestionsQuery);
  return sendSuccess(res, 200, 'Questions retrieved', data);
});

export const getQuestion = asyncHandler(async (req, res) => {
  const data = await questionService.getQuestion(String(req.params.questionId), {
    includeAnswerKey: true,
  });
  return sendSuccess(res, 200, 'Question retrieved', data);
});

export const previewQuestion = asyncHandler(async (req, res) => {
  const data = await questionService.previewQuestion(String(req.params.questionId));
  return sendSuccess(res, 200, 'Question preview', data);
});

export const updateQuestion = asyncHandler(async (req, res) => {
  const data = await questionService.updateQuestion({
    ...audit(req),
    questionId: String(req.params.questionId),
    input: req.body as UpdateQuestionInput,
  });
  return sendSuccess(res, 200, 'Question updated', data);
});

export const submitQuestionReview = asyncHandler(async (req, res) => {
  const data = await questionService.submitQuestionReview({
    ...audit(req),
    questionId: String(req.params.questionId),
  });
  return sendSuccess(res, 200, 'Question submitted for review', data);
});

export const approveQuestion = asyncHandler(async (req, res) => {
  const data = await questionService.approveQuestion({
    ...audit(req),
    questionId: String(req.params.questionId),
  });
  return sendSuccess(res, 200, 'Question approved', data);
});

export const rejectQuestion = asyncHandler(async (req, res) => {
  const data = await questionService.rejectQuestion({
    ...audit(req),
    questionId: String(req.params.questionId),
    input: req.body as RejectQuestionInput,
  });
  return sendSuccess(res, 200, 'Question rejected', data);
});

export const publishQuestion = asyncHandler(async (req, res) => {
  const data = await questionService.publishQuestion({
    ...audit(req),
    questionId: String(req.params.questionId),
  });
  return sendSuccess(res, 200, 'Question published', data);
});

export const archiveQuestion = asyncHandler(async (req, res) => {
  const data = await questionService.archiveQuestion({
    ...audit(req),
    questionId: String(req.params.questionId),
  });
  return sendSuccess(res, 200, 'Question archived', data);
});

export const listQuestionVersions = asyncHandler(async (req, res) => {
  const data = await questionService.listQuestionVersions(String(req.params.questionId));
  return sendSuccess(res, 200, 'Question versions retrieved', data);
});

export const upsertSolution = asyncHandler(async (req, res) => {
  const data = await questionService.upsertSolution({
    ...audit(req),
    questionId: String(req.params.questionId),
    input: req.body as UpsertSolutionInput,
  });
  return sendSuccess(res, 200, 'Solution saved', data);
});

/** Stage 5 stubs — AI not implemented yet. */
export const generateSolution = asyncHandler(async (_req, _res) => {
  throw ApiError.badRequest('AI solution generation is not available yet (Stage 5)');
});

export const generateSimilar = asyncHandler(async (_req, _res) => {
  throw ApiError.badRequest('Similar question generation is not available yet (Stage 5)');
});
