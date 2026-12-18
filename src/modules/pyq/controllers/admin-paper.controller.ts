import type { Request } from 'express';
import { asyncHandler } from '../../../utils/asyncHandler';
import { sendSuccess } from '../../../utils/ApiResponse';
import { getClientIp, getUserAgent } from '../../../utils/client';
import * as paperService from '../services/admin-paper.service';
import type {
  CreatePaperInput,
  CreateSectionInput,
  ListPapersQuery,
  UpdatePaperInput,
  UpdateSectionInput,
} from '../validators/admin-paper.validators';

function audit(req: Request) {
  return {
    adminId: req.user!.id,
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  };
}

export const createPaper = asyncHandler(async (req, res) => {
  const data = await paperService.createPaper({
    ...audit(req),
    input: req.body as CreatePaperInput,
  });
  return sendSuccess(res, 201, 'Question paper created', data);
});

export const listPapers = asyncHandler(async (req, res) => {
  const data = await paperService.listPapers(req.query as unknown as ListPapersQuery);
  return sendSuccess(res, 200, 'Question papers retrieved', data);
});

export const getPaper = asyncHandler(async (req, res) => {
  const data = await paperService.getPaper(String(req.params.paperId));
  return sendSuccess(res, 200, 'Question paper retrieved', data);
});

export const updatePaper = asyncHandler(async (req, res) => {
  const data = await paperService.updatePaper({
    ...audit(req),
    paperId: String(req.params.paperId),
    input: req.body as UpdatePaperInput,
  });
  return sendSuccess(res, 200, 'Question paper updated', data);
});

export const createSection = asyncHandler(async (req, res) => {
  const data = await paperService.createSection({
    ...audit(req),
    paperId: String(req.params.paperId),
    input: req.body as CreateSectionInput,
  });
  return sendSuccess(res, 201, 'Section created', data);
});

export const updateSection = asyncHandler(async (req, res) => {
  const data = await paperService.updateSection({
    ...audit(req),
    paperId: String(req.params.paperId),
    sectionId: String(req.params.sectionId),
    input: req.body as UpdateSectionInput,
  });
  return sendSuccess(res, 200, 'Section updated', data);
});

export const submitPaperReview = asyncHandler(async (req, res) => {
  const data = await paperService.submitPaperReview({
    ...audit(req),
    paperId: String(req.params.paperId),
  });
  return sendSuccess(res, 200, 'Paper submitted for review', data);
});

export const approvePaper = asyncHandler(async (req, res) => {
  const data = await paperService.approvePaper({
    ...audit(req),
    paperId: String(req.params.paperId),
  });
  return sendSuccess(res, 200, 'Paper approved', data);
});

export const publishPaper = asyncHandler(async (req, res) => {
  const data = await paperService.publishPaper({
    ...audit(req),
    paperId: String(req.params.paperId),
  });
  return sendSuccess(res, 200, 'Paper published', data);
});
