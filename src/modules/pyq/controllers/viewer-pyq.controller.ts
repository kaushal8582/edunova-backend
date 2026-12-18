import { asyncHandler } from '../../../utils/asyncHandler';
import { sendSuccess } from '../../../utils/ApiResponse';
import * as viewerService from '../services/viewer-pyq.service';
import type {
  ViewerAcademicLevelsQuery,
  ViewerChaptersQuery,
  ViewerExamsQuery,
  ViewerPapersQuery,
  ViewerQuestionsQuery,
  ViewerSubjectsQuery,
  ViewerSyllabiQuery,
  ViewerTopicsQuery,
} from '../validators/viewer-pyq.validators';

export const listExams = asyncHandler(async (req, res) => {
  const data = await viewerService.listExams(req.query as unknown as ViewerExamsQuery);
  return sendSuccess(res, 200, 'Exams retrieved', data);
});

export const listAcademicLevels = asyncHandler(async (req, res) => {
  const data = await viewerService.listAcademicLevels(
    req.query as unknown as ViewerAcademicLevelsQuery
  );
  return sendSuccess(res, 200, 'Academic levels retrieved', data);
});

export const listSubjects = asyncHandler(async (req, res) => {
  const data = await viewerService.listSubjects(req.query as unknown as ViewerSubjectsQuery);
  return sendSuccess(res, 200, 'Subjects retrieved', data);
});

export const listSyllabi = asyncHandler(async (req, res) => {
  const data = await viewerService.listSyllabi(req.query as unknown as ViewerSyllabiQuery);
  return sendSuccess(res, 200, 'Syllabi retrieved', data);
});

export const listChapters = asyncHandler(async (req, res) => {
  const data = await viewerService.listChapters(req.query as unknown as ViewerChaptersQuery);
  return sendSuccess(res, 200, 'Chapters retrieved', data);
});

export const listTopics = asyncHandler(async (req, res) => {
  const data = await viewerService.listTopics(req.query as unknown as ViewerTopicsQuery);
  return sendSuccess(res, 200, 'Topics retrieved', data);
});

export const listPapers = asyncHandler(async (req, res) => {
  const data = await viewerService.listPapers(req.query as unknown as ViewerPapersQuery);
  return sendSuccess(res, 200, 'Papers retrieved', data);
});

export const getPaper = asyncHandler(async (req, res) => {
  const data = await viewerService.getPaper(String(req.params.paperId));
  return sendSuccess(res, 200, 'Paper retrieved', data);
});

export const listQuestions = asyncHandler(async (req, res) => {
  const data = await viewerService.listQuestions(req.query as unknown as ViewerQuestionsQuery);
  return sendSuccess(res, 200, 'Questions retrieved', data);
});

export const getQuestion = asyncHandler(async (req, res) => {
  const data = await viewerService.getQuestion(String(req.params.questionId));
  return sendSuccess(res, 200, 'Question retrieved', data);
});
