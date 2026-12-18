import type { Request } from 'express';
import { asyncHandler } from '../../../utils/asyncHandler';
import { sendSuccess } from '../../../utils/ApiResponse';
import * as mePyqService from '../services/me-pyq.service';
import * as analyticsService from '../services/analytics.service';
import type {
  CreateBookmarkInput,
  CreateReportInput,
  HistoryQuery,
  WeakTopicsQuery,
} from '../validators/me-pyq.validators';

export const addBookmark = asyncHandler(async (req: Request, res) => {
  const body = req.body as CreateBookmarkInput;
  const data = await mePyqService.addBookmark({
    userId: req.user!.id,
    questionId: body.questionId,
    note: body.note,
  });
  return sendSuccess(res, 201, 'Question bookmarked', data);
});

export const listBookmarks = asyncHandler(async (req: Request, res) => {
  const data = await mePyqService.listBookmarks(req.user!.id);
  return sendSuccess(res, 200, 'Bookmarks retrieved', data);
});

export const removeBookmark = asyncHandler(async (req: Request, res) => {
  const data = await mePyqService.removeBookmark(
    req.user!.id,
    String(req.params.questionId)
  );
  return sendSuccess(res, 200, 'Bookmark removed', data);
});

export const reportQuestion = asyncHandler(async (req: Request, res) => {
  const body = req.body as CreateReportInput;
  const data = await mePyqService.reportQuestion({
    userId: req.user!.id,
    questionId: String(req.params.questionId),
    reason: body.reason,
    description: body.description,
  });
  return sendSuccess(res, 201, 'Question reported', data);
});

export const getPerformance = asyncHandler(async (req: Request, res) => {
  const data = await analyticsService.getPerformance(req.user!.id);
  return sendSuccess(res, 200, 'Performance retrieved', data);
});

export const getWeakTopics = asyncHandler(async (req: Request, res) => {
  const query = req.query as unknown as WeakTopicsQuery;
  const data = await analyticsService.getWeakTopics(req.user!.id, query.limit);
  return sendSuccess(res, 200, 'Weak topics retrieved', data);
});

export const getHistory = asyncHandler(async (req: Request, res) => {
  const query = req.query as unknown as HistoryQuery;
  const data = await analyticsService.getHistory(req.user!.id, query);
  return sendSuccess(res, 200, 'Practice history retrieved', data);
});
