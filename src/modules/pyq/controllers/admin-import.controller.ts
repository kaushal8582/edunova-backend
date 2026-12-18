import type { Request } from 'express';
import { asyncHandler } from '../../../utils/asyncHandler';
import { sendSuccess } from '../../../utils/ApiResponse';
import { getClientIp, getUserAgent } from '../../../utils/client';
import * as importService from '../services/admin-import.service';
import type {
  CompleteImportInput,
  ImportUploadUrlsInput,
  PatchImportQuestionInput,
  StartImportInput,
} from '../validators/admin-import.validators';

function audit(req: Request) {
  return {
    adminId: req.user!.id,
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  };
}

export const createImportUploadUrls = asyncHandler(async (req, res) => {
  const data = await importService.createImportUploadUrls({
    ...audit(req),
    paperId: String(req.params.paperId),
    input: req.body as ImportUploadUrlsInput,
  });
  return sendSuccess(res, 201, 'Import upload URLs created', data);
});

export const completeImportUpload = asyncHandler(async (req, res) => {
  const data = await importService.completeImportUpload({
    ...audit(req),
    paperId: String(req.params.paperId),
    input: req.body as CompleteImportInput,
  });
  return sendSuccess(res, 200, 'Import processing started', data);
});

export const startImport = asyncHandler(async (req, res) => {
  const data = await importService.startImport({
    ...audit(req),
    paperId: String(req.params.paperId),
    input: req.body as StartImportInput,
  });
  return sendSuccess(res, 201, 'Import started', data);
});

export const getImportJob = asyncHandler(async (req, res) => {
  const data = await importService.getImportJob(String(req.params.jobId));
  return sendSuccess(res, 200, 'Import job retrieved', data);
});

export const listImportJobQuestions = asyncHandler(async (req, res) => {
  const data = await importService.listImportJobQuestions(String(req.params.jobId));
  return sendSuccess(res, 200, 'Import questions retrieved', data);
});

export const patchImportJobQuestion = asyncHandler(async (req, res) => {
  const data = await importService.patchImportJobQuestion({
    ...audit(req),
    jobId: String(req.params.jobId),
    questionId: String(req.params.questionId),
    input: req.body as PatchImportQuestionInput,
  });
  return sendSuccess(res, 200, 'Import question updated', data);
});

export const completeImportReview = asyncHandler(async (req, res) => {
  const data = await importService.completeImportReview({
    ...audit(req),
    jobId: String(req.params.jobId),
  });
  return sendSuccess(res, 200, 'Import review completed', data);
});

export const retryImportJob = asyncHandler(async (req, res) => {
  const data = await importService.retryImportJob({
    ...audit(req),
    jobId: String(req.params.jobId),
  });
  return sendSuccess(res, 200, 'Import retry started', data);
});
