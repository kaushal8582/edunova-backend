import type { Request } from 'express';
import { asyncHandler } from '../../../utils/asyncHandler';
import { sendSuccess } from '../../../utils/ApiResponse';
import * as practiceService from '../services/practice.service';
import type {
  CreatePracticeSessionInput,
  SaveAnswerInput,
} from '../validators/practice.validators';

export const createSession = asyncHandler(async (req: Request, res) => {
  const data = await practiceService.createSession({
    userId: req.user!.id,
    input: req.body as CreatePracticeSessionInput,
  });
  return sendSuccess(res, 201, 'Practice session started', data);
});

export const getSession = asyncHandler(async (req: Request, res) => {
  const data = await practiceService.getSession(
    req.user!.id,
    String(req.params.sessionId)
  );
  return sendSuccess(res, 200, 'Practice session retrieved', data);
});

export const saveAnswer = asyncHandler(async (req: Request, res) => {
  const data = await practiceService.saveAnswer({
    userId: req.user!.id,
    sessionId: String(req.params.sessionId),
    questionId: String(req.params.questionId),
    input: req.body as SaveAnswerInput,
  });
  return sendSuccess(res, 200, 'Answer saved', data);
});

export const submitSession = asyncHandler(async (req: Request, res) => {
  const data = await practiceService.submitSession({
    userId: req.user!.id,
    sessionId: String(req.params.sessionId),
  });
  return sendSuccess(res, 200, 'Practice session submitted', data);
});

export const getResult = asyncHandler(async (req: Request, res) => {
  const data = await practiceService.getResult(
    req.user!.id,
    String(req.params.sessionId)
  );
  return sendSuccess(res, 200, 'Practice result retrieved', data);
});

export const generateSimilar = asyncHandler(async (req: Request, res) => {
  const data = await practiceService.generateSimilarForPractice(
    req.user!.id,
    String(req.params.questionId)
  );
  return sendSuccess(res, 200, 'Similar questions', data);
});
