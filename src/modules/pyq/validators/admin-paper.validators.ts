import { z } from 'zod';
import {
  QUESTION_PAPER_SOURCES,
  QUESTION_PAPER_STATUSES,
} from '../../../constants/pyq.constants';

const objectId = z.string().trim().min(1);

export const paperIdParamsSchema = z.object({ paperId: objectId });
export const sectionParamsSchema = z.object({
  paperId: objectId,
  sectionId: objectId,
});

export const createPaperSchema = z
  .object({
    examId: objectId,
    academicLevelId: objectId.optional().nullable(),
    syllabusId: objectId.optional().nullable(),
    subjectId: objectId,
    title: z.string().trim().min(1).max(500),
    description: z.string().trim().max(10_000).optional(),
    year: z.number().int().min(1900).max(2100).optional(),
    examDate: z.coerce.date().optional(),
    paperCode: z.string().trim().max(64).optional(),
    setCode: z.string().trim().max(64).optional(),
    shift: z.string().trim().max(64).optional(),
    language: z.string().trim().min(2).max(16).default('en'),
    totalMarks: z.number().min(0).optional(),
    durationMinutes: z.number().int().min(1).optional(),
    instructions: z.string().trim().max(20_000).optional(),
    source: z.enum(QUESTION_PAPER_SOURCES as [string, ...string[]]).default('ADMIN_CREATED'),
    sourceReference: z.string().trim().max(1000).optional(),
    sourceDocumentStorageKey: z
      .string()
      .trim()
      .min(1)
      .max(512)
      .regex(/^[a-zA-Z0-9/_.:-]+$/)
      .optional(),
  })
  .strict();

export const updatePaperSchema = createPaperSchema
  .omit({ examId: true, subjectId: true })
  .partial()
  .extend({
    subjectId: objectId.optional(),
  })
  .strict();

export const listPapersQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  examId: objectId.optional(),
  subjectId: objectId.optional(),
  year: z.coerce.number().int().min(1900).max(2100).optional(),
  status: z.enum(QUESTION_PAPER_STATUSES as [string, ...string[]]).optional(),
  search: z.string().trim().max(200).optional(),
});

export const createSectionSchema = z
  .object({
    title: z.string().trim().min(1).max(300),
    sectionCode: z.string().trim().max(64).optional(),
    instructions: z.string().trim().max(10_000).optional(),
    displayOrder: z.number().int().min(0).default(0),
    marksPerQuestion: z.number().min(0).optional(),
    negativeMarks: z.number().min(0).optional(),
    questionIds: z.array(objectId).max(500).default([]),
  })
  .strict();

export const updateSectionSchema = createSectionSchema.partial().strict();

export type CreatePaperInput = z.infer<typeof createPaperSchema>;
export type UpdatePaperInput = z.infer<typeof updatePaperSchema>;
export type ListPapersQuery = z.infer<typeof listPapersQuerySchema>;
export type CreateSectionInput = z.infer<typeof createSectionSchema>;
export type UpdateSectionInput = z.infer<typeof updateSectionSchema>;
