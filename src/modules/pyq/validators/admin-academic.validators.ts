import { z } from 'zod';
import {
  ACADEMIC_ENTITY_STATUSES,
  ACADEMIC_LEVEL_TYPES,
  EXAM_CATEGORIES,
  EXAM_STATUSES,
  SYLLABUS_STATUSES,
} from '../../../constants/pyq.constants';

const objectId = z.string().trim().min(1);
const langCode = z.string().trim().min(2).max(16);

export const examIdParamsSchema = z.object({ examId: objectId });
export const academicLevelIdParamsSchema = z.object({ levelId: objectId });
export const subjectIdParamsSchema = z.object({ subjectId: objectId });
export const syllabusIdParamsSchema = z.object({ syllabusId: objectId });
export const chapterIdParamsSchema = z.object({ chapterId: objectId });
export const topicIdParamsSchema = z.object({ topicId: objectId });

export const createExamSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    slug: z.string().trim().min(1).max(200).optional(),
    code: z.string().trim().min(1).max(64),
    category: z.enum(EXAM_CATEGORIES as [string, ...string[]]),
    conductingOrganization: z.string().trim().max(300).optional(),
    description: z.string().trim().max(10_000).optional(),
    logoStorageKey: z
      .string()
      .trim()
      .min(1)
      .max(512)
      .regex(/^[a-zA-Z0-9/_.:-]+$/)
      .optional(),
    supportedLanguages: z.array(langCode).min(1).max(20).default(['en']),
  })
  .strict();

export const updateExamSchema = createExamSchema
  .partial()
  .extend({
    status: z.enum(EXAM_STATUSES as [string, ...string[]]).optional(),
  })
  .strict();

export const listExamsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  search: z.string().trim().max(200).optional(),
  status: z.enum(EXAM_STATUSES as [string, ...string[]]).optional(),
  category: z.enum(EXAM_CATEGORIES as [string, ...string[]]).optional(),
});

export const createAcademicLevelSchema = z
  .object({
    examId: objectId,
    name: z.string().trim().min(1).max(200),
    code: z.string().trim().min(1).max(64),
    levelType: z
      .enum(ACADEMIC_LEVEL_TYPES as [string, ...string[]])
      .default('CLASS'),
    displayOrder: z.number().int().min(0).default(0),
  })
  .strict();

export const updateAcademicLevelSchema = z
  .object({
    name: z.string().trim().min(1).max(200).optional(),
    code: z.string().trim().min(1).max(64).optional(),
    levelType: z.enum(ACADEMIC_LEVEL_TYPES as [string, ...string[]]).optional(),
    displayOrder: z.number().int().min(0).optional(),
    status: z.enum(ACADEMIC_ENTITY_STATUSES as [string, ...string[]]).optional(),
  })
  .strict();

export const listAcademicLevelsQuerySchema = z.object({
  examId: objectId.optional(),
  status: z.enum(ACADEMIC_ENTITY_STATUSES as [string, ...string[]]).optional(),
});

export const createSubjectSchema = z
  .object({
    examId: objectId,
    name: z.string().trim().min(1).max(200),
    slug: z.string().trim().min(1).max(200).optional(),
    code: z.string().trim().min(1).max(64),
    description: z.string().trim().max(5000).optional(),
    languages: z.array(langCode).max(20).default(['en']),
    displayOrder: z.number().int().min(0).default(0),
  })
  .strict();

export const updateSubjectSchema = createSubjectSchema
  .omit({ examId: true })
  .partial()
  .extend({
    status: z.enum(ACADEMIC_ENTITY_STATUSES as [string, ...string[]]).optional(),
  })
  .strict();

export const listSubjectsQuerySchema = z.object({
  examId: objectId.optional(),
  status: z.enum(ACADEMIC_ENTITY_STATUSES as [string, ...string[]]).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  search: z.string().trim().max(200).optional(),
});

export const createSyllabusSchema = z
  .object({
    examId: objectId,
    academicLevelId: objectId.optional().nullable(),
    subjectId: objectId,
    name: z.string().trim().min(1).max(300),
    version: z.string().trim().min(1).max(64),
    effectiveFrom: z.coerce.date().optional(),
    effectiveTo: z.coerce.date().optional(),
    status: z.enum(SYLLABUS_STATUSES as [string, ...string[]]).default('DRAFT'),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.effectiveFrom && data.effectiveTo && data.effectiveTo < data.effectiveFrom) {
      ctx.addIssue({
        code: 'custom',
        message: 'effectiveTo must be on or after effectiveFrom',
        path: ['effectiveTo'],
      });
    }
  });

export const updateSyllabusSchema = z
  .object({
    academicLevelId: objectId.optional().nullable(),
    name: z.string().trim().min(1).max(300).optional(),
    version: z.string().trim().min(1).max(64).optional(),
    effectiveFrom: z.coerce.date().optional().nullable(),
    effectiveTo: z.coerce.date().optional().nullable(),
    status: z.enum(SYLLABUS_STATUSES as [string, ...string[]]).optional(),
  })
  .strict();

export const listSyllabiQuerySchema = z.object({
  examId: objectId.optional(),
  subjectId: objectId.optional(),
  academicLevelId: objectId.optional(),
  status: z.enum(SYLLABUS_STATUSES as [string, ...string[]]).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const createChapterSchema = z
  .object({
    examId: objectId,
    syllabusId: objectId,
    subjectId: objectId,
    name: z.string().trim().min(1).max(300),
    slug: z.string().trim().min(1).max(300).optional(),
    chapterNumber: z.number().int().min(0).optional(),
    description: z.string().trim().max(5000).optional(),
    parentChapterId: objectId.optional().nullable(),
    displayOrder: z.number().int().min(0).default(0),
  })
  .strict();

export const updateChapterSchema = z
  .object({
    name: z.string().trim().min(1).max(300).optional(),
    slug: z.string().trim().min(1).max(300).optional(),
    chapterNumber: z.number().int().min(0).optional().nullable(),
    description: z.string().trim().max(5000).optional().nullable(),
    parentChapterId: objectId.optional().nullable(),
    displayOrder: z.number().int().min(0).optional(),
    status: z.enum(ACADEMIC_ENTITY_STATUSES as [string, ...string[]]).optional(),
  })
  .strict();

export const listChaptersQuerySchema = z.object({
  syllabusId: objectId.optional(),
  examId: objectId.optional(),
  subjectId: objectId.optional(),
  status: z.enum(ACADEMIC_ENTITY_STATUSES as [string, ...string[]]).optional(),
});

export const createTopicSchema = z
  .object({
    examId: objectId,
    syllabusId: objectId,
    subjectId: objectId,
    chapterId: objectId,
    parentTopicId: objectId.optional().nullable(),
    name: z.string().trim().min(1).max(300),
    slug: z.string().trim().min(1).max(300).optional(),
    description: z.string().trim().max(5000).optional(),
    displayOrder: z.number().int().min(0).default(0),
  })
  .strict();

export const updateTopicSchema = z
  .object({
    name: z.string().trim().min(1).max(300).optional(),
    slug: z.string().trim().min(1).max(300).optional(),
    description: z.string().trim().max(5000).optional().nullable(),
    parentTopicId: objectId.optional().nullable(),
    displayOrder: z.number().int().min(0).optional(),
    status: z.enum(ACADEMIC_ENTITY_STATUSES as [string, ...string[]]).optional(),
  })
  .strict();

export const listTopicsQuerySchema = z.object({
  chapterId: objectId.optional(),
  syllabusId: objectId.optional(),
  examId: objectId.optional(),
  subjectId: objectId.optional(),
  status: z.enum(ACADEMIC_ENTITY_STATUSES as [string, ...string[]]).optional(),
});

export const academicStructureQuerySchema = z.object({
  examId: objectId,
  syllabusId: objectId.optional(),
  subjectId: objectId.optional(),
  includeInactive: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
});

export type CreateExamInput = z.infer<typeof createExamSchema>;
export type UpdateExamInput = z.infer<typeof updateExamSchema>;
export type ListExamsQuery = z.infer<typeof listExamsQuerySchema>;
export type CreateAcademicLevelInput = z.infer<typeof createAcademicLevelSchema>;
export type UpdateAcademicLevelInput = z.infer<typeof updateAcademicLevelSchema>;
export type ListAcademicLevelsQuery = z.infer<typeof listAcademicLevelsQuerySchema>;
export type CreateSubjectInput = z.infer<typeof createSubjectSchema>;
export type UpdateSubjectInput = z.infer<typeof updateSubjectSchema>;
export type ListSubjectsQuery = z.infer<typeof listSubjectsQuerySchema>;
export type CreateSyllabusInput = z.infer<typeof createSyllabusSchema>;
export type UpdateSyllabusInput = z.infer<typeof updateSyllabusSchema>;
export type ListSyllabiQuery = z.infer<typeof listSyllabiQuerySchema>;
export type CreateChapterInput = z.infer<typeof createChapterSchema>;
export type UpdateChapterInput = z.infer<typeof updateChapterSchema>;
export type ListChaptersQuery = z.infer<typeof listChaptersQuerySchema>;
export type CreateTopicInput = z.infer<typeof createTopicSchema>;
export type UpdateTopicInput = z.infer<typeof updateTopicSchema>;
export type ListTopicsQuery = z.infer<typeof listTopicsQuerySchema>;
export type AcademicStructureQuery = z.infer<typeof academicStructureQuerySchema>;
