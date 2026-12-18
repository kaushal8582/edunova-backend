import type { Request } from 'express';
import { asyncHandler } from '../../../utils/asyncHandler';
import { sendSuccess } from '../../../utils/ApiResponse';
import { getClientIp, getUserAgent } from '../../../utils/client';
import * as academicService from '../services/admin-academic.service';
import type {
  AcademicStructureQuery,
  CreateAcademicLevelInput,
  CreateChapterInput,
  CreateExamInput,
  CreateSubjectInput,
  CreateSyllabusInput,
  CreateTopicInput,
  ListAcademicLevelsQuery,
  ListChaptersQuery,
  ListExamsQuery,
  ListSubjectsQuery,
  ListSyllabiQuery,
  ListTopicsQuery,
  UpdateAcademicLevelInput,
  UpdateChapterInput,
  UpdateExamInput,
  UpdateSubjectInput,
  UpdateSyllabusInput,
  UpdateTopicInput,
} from '../validators/admin-academic.validators';

function audit(req: Request) {
  return {
    adminId: req.user!.id,
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  };
}

// Exams
export const createExam = asyncHandler(async (req, res) => {
  const data = await academicService.createExam({
    ...audit(req),
    input: req.body as CreateExamInput,
  });
  return sendSuccess(res, 201, 'Exam created', data);
});

export const listExams = asyncHandler(async (req, res) => {
  const data = await academicService.listExams(req.query as unknown as ListExamsQuery);
  return sendSuccess(res, 200, 'Exams retrieved', data);
});

export const getExam = asyncHandler(async (req, res) => {
  const data = await academicService.getExam(String(req.params.examId));
  return sendSuccess(res, 200, 'Exam retrieved', data);
});

export const updateExam = asyncHandler(async (req, res) => {
  const data = await academicService.updateExam({
    ...audit(req),
    examId: String(req.params.examId),
    input: req.body as UpdateExamInput,
  });
  return sendSuccess(res, 200, 'Exam updated', data);
});

export const archiveExam = asyncHandler(async (req, res) => {
  const data = await academicService.archiveExam({
    ...audit(req),
    examId: String(req.params.examId),
  });
  return sendSuccess(res, 200, 'Exam archived', data);
});

// Academic levels
export const createAcademicLevel = asyncHandler(async (req, res) => {
  const data = await academicService.createAcademicLevel({
    ...audit(req),
    input: req.body as CreateAcademicLevelInput,
  });
  return sendSuccess(res, 201, 'Academic level created', data);
});

export const listAcademicLevels = asyncHandler(async (req, res) => {
  const data = await academicService.listAcademicLevels(
    req.query as unknown as ListAcademicLevelsQuery
  );
  return sendSuccess(res, 200, 'Academic levels retrieved', data);
});

export const getAcademicLevel = asyncHandler(async (req, res) => {
  const data = await academicService.getAcademicLevel(String(req.params.levelId));
  return sendSuccess(res, 200, 'Academic level retrieved', data);
});

export const updateAcademicLevel = asyncHandler(async (req, res) => {
  const data = await academicService.updateAcademicLevel({
    ...audit(req),
    levelId: String(req.params.levelId),
    input: req.body as UpdateAcademicLevelInput,
  });
  return sendSuccess(res, 200, 'Academic level updated', data);
});

export const archiveAcademicLevel = asyncHandler(async (req, res) => {
  const data = await academicService.archiveAcademicLevel({
    ...audit(req),
    levelId: String(req.params.levelId),
  });
  return sendSuccess(res, 200, 'Academic level archived', data);
});

// Subjects
export const createSubject = asyncHandler(async (req, res) => {
  const data = await academicService.createSubject({
    ...audit(req),
    input: req.body as CreateSubjectInput,
  });
  return sendSuccess(res, 201, 'Subject created', data);
});

export const listSubjects = asyncHandler(async (req, res) => {
  const data = await academicService.listSubjects(req.query as unknown as ListSubjectsQuery);
  return sendSuccess(res, 200, 'Subjects retrieved', data);
});

export const getSubject = asyncHandler(async (req, res) => {
  const data = await academicService.getSubject(String(req.params.subjectId));
  return sendSuccess(res, 200, 'Subject retrieved', data);
});

export const updateSubject = asyncHandler(async (req, res) => {
  const data = await academicService.updateSubject({
    ...audit(req),
    subjectId: String(req.params.subjectId),
    input: req.body as UpdateSubjectInput,
  });
  return sendSuccess(res, 200, 'Subject updated', data);
});

export const archiveSubject = asyncHandler(async (req, res) => {
  const data = await academicService.archiveSubject({
    ...audit(req),
    subjectId: String(req.params.subjectId),
  });
  return sendSuccess(res, 200, 'Subject archived', data);
});

// Syllabi
export const createSyllabus = asyncHandler(async (req, res) => {
  const data = await academicService.createSyllabus({
    ...audit(req),
    input: req.body as CreateSyllabusInput,
  });
  return sendSuccess(res, 201, 'Syllabus created', data);
});

export const listSyllabi = asyncHandler(async (req, res) => {
  const data = await academicService.listSyllabi(req.query as unknown as ListSyllabiQuery);
  return sendSuccess(res, 200, 'Syllabi retrieved', data);
});

export const getSyllabus = asyncHandler(async (req, res) => {
  const data = await academicService.getSyllabus(String(req.params.syllabusId));
  return sendSuccess(res, 200, 'Syllabus retrieved', data);
});

export const updateSyllabus = asyncHandler(async (req, res) => {
  const data = await academicService.updateSyllabus({
    ...audit(req),
    syllabusId: String(req.params.syllabusId),
    input: req.body as UpdateSyllabusInput,
  });
  return sendSuccess(res, 200, 'Syllabus updated', data);
});

export const archiveSyllabus = asyncHandler(async (req, res) => {
  const data = await academicService.archiveSyllabus({
    ...audit(req),
    syllabusId: String(req.params.syllabusId),
  });
  return sendSuccess(res, 200, 'Syllabus archived', data);
});

// Chapters
export const createChapter = asyncHandler(async (req, res) => {
  const data = await academicService.createChapter({
    ...audit(req),
    input: req.body as CreateChapterInput,
  });
  return sendSuccess(res, 201, 'Chapter created', data);
});

export const listChapters = asyncHandler(async (req, res) => {
  const data = await academicService.listChapters(req.query as unknown as ListChaptersQuery);
  return sendSuccess(res, 200, 'Chapters retrieved', data);
});

export const getChapter = asyncHandler(async (req, res) => {
  const data = await academicService.getChapter(String(req.params.chapterId));
  return sendSuccess(res, 200, 'Chapter retrieved', data);
});

export const updateChapter = asyncHandler(async (req, res) => {
  const data = await academicService.updateChapter({
    ...audit(req),
    chapterId: String(req.params.chapterId),
    input: req.body as UpdateChapterInput,
  });
  return sendSuccess(res, 200, 'Chapter updated', data);
});

export const archiveChapter = asyncHandler(async (req, res) => {
  const data = await academicService.archiveChapter({
    ...audit(req),
    chapterId: String(req.params.chapterId),
  });
  return sendSuccess(res, 200, 'Chapter archived', data);
});

// Topics
export const createTopic = asyncHandler(async (req, res) => {
  const data = await academicService.createTopic({
    ...audit(req),
    input: req.body as CreateTopicInput,
  });
  return sendSuccess(res, 201, 'Topic created', data);
});

export const listTopics = asyncHandler(async (req, res) => {
  const data = await academicService.listTopics(req.query as unknown as ListTopicsQuery);
  return sendSuccess(res, 200, 'Topics retrieved', data);
});

export const getTopic = asyncHandler(async (req, res) => {
  const data = await academicService.getTopic(String(req.params.topicId));
  return sendSuccess(res, 200, 'Topic retrieved', data);
});

export const updateTopic = asyncHandler(async (req, res) => {
  const data = await academicService.updateTopic({
    ...audit(req),
    topicId: String(req.params.topicId),
    input: req.body as UpdateTopicInput,
  });
  return sendSuccess(res, 200, 'Topic updated', data);
});

export const archiveTopic = asyncHandler(async (req, res) => {
  const data = await academicService.archiveTopic({
    ...audit(req),
    topicId: String(req.params.topicId),
  });
  return sendSuccess(res, 200, 'Topic archived', data);
});

// Aggregated structure
export const getAcademicStructure = asyncHandler(async (req, res) => {
  const data = await academicService.getAcademicStructure(
    req.query as unknown as AcademicStructureQuery
  );
  return sendSuccess(res, 200, 'Academic structure retrieved', data);
});
