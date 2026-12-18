import type { QuizLanguage } from '../../../constants/quiz.constants';
import { asyncHandler } from '../../../utils/asyncHandler';
import { sendSuccess } from '../../../utils/ApiResponse';
import * as lbSvc from '../services/quiz-leaderboard.service';
import * as studentSvc from '../services/student-quiz.service';

export const listStudentQuizSets = asyncHandler(async (req, res) => {
  const data = await studentSvc.listStudentQuizSets(
    req.user!.id,
    req.query as Record<string, unknown>
  );
  sendSuccess(res, 200, 'Quiz sets fetched', data);
});

export const getStudentQuizSetDetail = asyncHandler(async (req, res) => {
  const data = await studentSvc.getStudentQuizSetDetail(req.user!.id, String(req.params.setId));
  sendSuccess(res, 200, 'Quiz set fetched', data);
});

export const joinQuizSet = asyncHandler(async (req, res) => {
  const data = await studentSvc.joinStudentQuizSet({
    studentId: req.user!.id,
    setId: String(req.params.setId),
  });
  sendSuccess(res, data.created ? 201 : 200, data.created ? 'Joined quiz set' : 'Already joined', data);
});

export const startQuizAttempt = asyncHandler(async (req, res) => {
  const data = await studentSvc.startStudentQuizAttempt({
    studentId: req.user!.id,
    setId: String(req.params.setId),
    language: req.body?.language as QuizLanguage | undefined,
  });
  sendSuccess(res, 201, 'Quiz attempt started', data);
});

export const getQuizAttempt = asyncHandler(async (req, res) => {
  const data = await studentSvc.getStudentQuizAttempt({
    studentId: req.user!.id,
    attemptId: String(req.params.attemptId),
    lang: req.query?.lang as QuizLanguage | undefined,
  });
  sendSuccess(res, 200, 'Quiz attempt fetched', data);
});

export const saveQuizAnswer = asyncHandler(async (req, res) => {
  const data = await studentSvc.saveStudentQuizAnswer({
    studentId: req.user!.id,
    attemptId: String(req.params.attemptId),
    questionId: String(req.params.questionId),
    selectedOptionId: req.body?.selectedOptionId,
    isMarkedForReview: req.body?.isMarkedForReview,
  });
  sendSuccess(res, 200, 'Answer saved', data);
});

export const submitQuizAttempt = asyncHandler(async (req, res) => {
  const data = await studentSvc.submitStudentQuizAttempt({
    studentId: req.user!.id,
    attemptId: String(req.params.attemptId),
  });
  sendSuccess(res, 200, 'Quiz attempt submitted', data);
});

export const getQuizResult = asyncHandler(async (req, res) => {
  const data = await studentSvc.getStudentQuizResult({
    studentId: req.user!.id,
    attemptId: String(req.params.attemptId),
    lang: req.query?.lang as QuizLanguage | undefined,
  });
  sendSuccess(res, 200, 'Quiz result fetched', data);
});

export const getSetLeaderboard = asyncHandler(async (req, res) => {
  const q = req.query as { page?: number; limit?: number };
  const data = await lbSvc.getSetLeaderboard({
    quizSetId: String(req.params.setId),
    page: q.page ? Number(q.page) : 1,
    limit: q.limit ? Number(q.limit) : 20,
    includeUnpublished: false,
    currentStudentId: req.user!.id,
  });
  sendSuccess(res, 200, 'Leaderboard fetched', data);
});

export const getScopedLeaderboard = asyncHandler(async (req, res) => {
  const q = req.query as {
    scope?: 'subject' | 'level' | 'program' | 'overall';
    scopeId?: string;
    page?: number;
    limit?: number;
  };
  const data = await lbSvc.getScopedLeaderboard({
    scope: q.scope ?? 'overall',
    scopeId: q.scopeId,
    page: q.page ? Number(q.page) : 1,
    limit: q.limit ? Number(q.limit) : 20,
    currentStudentId: req.user!.id,
  });
  sendSuccess(res, 200, 'Leaderboard fetched', data);
});
