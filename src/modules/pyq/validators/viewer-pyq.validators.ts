import { z } from 'zod';
import {
  QUESTION_DIFFICULTIES,
  QUESTION_SOURCE_TYPES,
  QUESTION_TYPES,
} from '../../../constants/pyq.constants';

const objectId = z.string().trim().min(1);

export const viewerExamIdQuerySchema = z.object({
  examId: objectId.optional(),
  status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
});

export const viewerExamsQuerySchema = z.object({
  category: z.enum(['SCHOOL', 'COMPETITIVE']).optional(),
  search: z.string().trim().max(200).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const viewerAcademicLevelsQuerySchema = z.object({
  examId: objectId,
});

export const viewerSubjectsQuerySchema = z.object({
  examId: objectId,
  search: z.string().trim().max(200).optional(),
});

export const viewerSyllabiQuerySchema = z.object({
  examId: objectId,
  subjectId: objectId.optional(),
  academicLevelId: objectId.optional(),
});

export const viewerChaptersQuerySchema = z.object({
  examId: objectId.optional(),
  syllabusId: objectId.optional(),
  subjectId: objectId.optional(),
});

export const viewerTopicsQuerySchema = z.object({
  chapterId: objectId.optional(),
  syllabusId: objectId.optional(),
  subjectId: objectId.optional(),
  examId: objectId.optional(),
});

export const viewerPapersQuerySchema = z.object({
  examId: objectId.optional(),
  subjectId: objectId.optional(),
  year: z.coerce.number().int().min(1900).max(2100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(200).optional(),
});

export const viewerPaperIdParamsSchema = z.object({ paperId: objectId });

export const viewerQuestionsQuerySchema = z.object({
  examId: objectId.optional(),
  subjectId: objectId.optional(),
  chapterId: objectId.optional(),
  topicId: objectId.optional(),
  paperId: objectId.optional(),
  year: z.coerce.number().int().min(1900).max(2100).optional(),
  difficulty: z.enum(QUESTION_DIFFICULTIES as [string, ...string[]]).optional(),
  questionType: z.enum(QUESTION_TYPES as [string, ...string[]]).optional(),
  sourceType: z.enum(QUESTION_SOURCE_TYPES as [string, ...string[]]).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(200).optional(),
});

export const viewerQuestionIdParamsSchema = z.object({ questionId: objectId });

export type ViewerExamsQuery = z.infer<typeof viewerExamsQuerySchema>;
export type ViewerAcademicLevelsQuery = z.infer<typeof viewerAcademicLevelsQuerySchema>;
export type ViewerSubjectsQuery = z.infer<typeof viewerSubjectsQuerySchema>;
export type ViewerSyllabiQuery = z.infer<typeof viewerSyllabiQuerySchema>;
export type ViewerChaptersQuery = z.infer<typeof viewerChaptersQuerySchema>;
export type ViewerTopicsQuery = z.infer<typeof viewerTopicsQuerySchema>;
export type ViewerPapersQuery = z.infer<typeof viewerPapersQuerySchema>;
export type ViewerQuestionsQuery = z.infer<typeof viewerQuestionsQuerySchema>;
