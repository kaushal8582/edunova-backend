import { z } from 'zod';
import {
  ACADEMIC_ENTITY_STATUSES,
  ACADEMIC_LEVEL_TYPES,
  EDUCATION_CATEGORY_NAMES,
  EXAM_AUTHORITY_TYPES,
  INSTITUTION_TYPES,
  PROGRAM_TYPES,
} from '../../../constants/pyq.constants';

const objectId = z.string().trim().min(1);
const optionalObjectId = z.preprocess(
  (v) => (v === '' || v === null ? undefined : v),
  objectId.optional()
);
const nullableObjectId = z.preprocess(
  (v) => (v === '' ? null : v),
  objectId.nullable().optional()
);

export const idParamsSchema = z.object({ id: objectId });

// ─── Education Categories ───────────────────────────────────────────────────

export const listCategoriesQuerySchema = z.object({
  status: z.enum(ACADEMIC_ENTITY_STATUSES as [string, ...string[]]).optional(),
  search: z.string().trim().max(120).optional(),
});

export const createEducationCategorySchema = z
  .object({
    name: z.enum(EDUCATION_CATEGORY_NAMES as [string, ...string[]]),
    label: z.string().trim().min(1).max(120),
    description: z.string().trim().max(2000).optional(),
    sortOrder: z.coerce.number().int().min(0).default(0),
  })
  .strict();

export const updateEducationCategorySchema = z
  .object({
    label: z.string().trim().min(1).max(120).optional(),
    description: z.string().trim().max(2000).optional(),
    sortOrder: z.coerce.number().int().min(0).optional(),
    status: z.enum(ACADEMIC_ENTITY_STATUSES as [string, ...string[]]).optional(),
  })
  .strict();

// ─── Exam Authorities ───────────────────────────────────────────────────────

export const listAuthoritiesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  search: z.string().trim().max(200).optional(),
  type: z.enum(EXAM_AUTHORITY_TYPES as [string, ...string[]]).optional(),
  educationCategoryId: optionalObjectId,
  status: z.enum(ACADEMIC_ENTITY_STATUSES as [string, ...string[]]).optional(),
});

export const createExamAuthoritySchema = z
  .object({
    name: z.string().trim().min(1).max(240),
    shortName: z.string().trim().min(1).max(64),
    type: z.enum(EXAM_AUTHORITY_TYPES as [string, ...string[]]),
    educationCategoryId: optionalObjectId,
    country: z.string().trim().min(1).max(100).default('India'),
    state: z.string().trim().max(120).optional(),
    description: z.string().trim().max(5000).optional(),
  })
  .strict();

export const updateExamAuthoritySchema = createExamAuthoritySchema
  .partial()
  .extend({
    educationCategoryId: nullableObjectId,
    status: z.enum(ACADEMIC_ENTITY_STATUSES as [string, ...string[]]).optional(),
  })
  .strict();

// ─── Institutions ───────────────────────────────────────────────────────────

export const listInstitutionsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  search: z.string().trim().max(200).optional(),
  institutionType: z.enum(INSTITUTION_TYPES as [string, ...string[]]).optional(),
  affiliatedAuthorityId: optionalObjectId,
  universityId: optionalObjectId,
  status: z.enum(ACADEMIC_ENTITY_STATUSES as [string, ...string[]]).optional(),
});

export const createInstitutionSchema = z
  .object({
    name: z.string().trim().min(1).max(240),
    shortName: z.string().trim().max(64).optional(),
    institutionType: z.enum(INSTITUTION_TYPES as [string, ...string[]]),
    affiliatedAuthorityId: optionalObjectId,
    universityId: optionalObjectId,
    address: z.string().trim().max(500).optional(),
    city: z.string().trim().max(120).optional(),
    state: z.string().trim().max(120).optional(),
    country: z.string().trim().min(1).max(100).default('India'),
  })
  .strict();

export const updateInstitutionSchema = createInstitutionSchema
  .partial()
  .extend({
    affiliatedAuthorityId: nullableObjectId,
    universityId: nullableObjectId,
    status: z.enum(ACADEMIC_ENTITY_STATUSES as [string, ...string[]]).optional(),
  })
  .strict();

// ─── Programs ───────────────────────────────────────────────────────────────

export const listProgramsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  search: z.string().trim().max(200).optional(),
  educationCategoryId: optionalObjectId,
  authorityId: optionalObjectId,
  programType: z.enum(PROGRAM_TYPES as [string, ...string[]]).optional(),
  status: z.enum(ACADEMIC_ENTITY_STATUSES as [string, ...string[]]).optional(),
});

export const createProgramSchema = z
  .object({
    name: z.string().trim().min(1).max(240),
    shortName: z.string().trim().min(1).max(64),
    programType: z.enum(PROGRAM_TYPES as [string, ...string[]]).default('UG'),
    durationYears: z.coerce.number().int().min(1).max(12).optional(),
    educationCategoryId: objectId,
    authorityId: optionalObjectId,
    description: z.string().trim().max(3000).optional(),
  })
  .strict();

export const updateProgramSchema = createProgramSchema
  .partial()
  .extend({
    authorityId: nullableObjectId,
    status: z.enum(ACADEMIC_ENTITY_STATUSES as [string, ...string[]]).optional(),
  })
  .strict();

// ─── Academic Levels (v2 + legacy compatible) ───────────────────────────────

export const listLevelsV2QuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  search: z.string().trim().max(200).optional(),
  examId: optionalObjectId,
  educationCategoryId: optionalObjectId,
  authorityId: optionalObjectId,
  programId: optionalObjectId,
  levelType: z.enum(ACADEMIC_LEVEL_TYPES as [string, ...string[]]).optional(),
  status: z.enum(ACADEMIC_ENTITY_STATUSES as [string, ...string[]]).optional(),
});

export const createLevelV2Schema = z
  .object({
    examId: optionalObjectId,
    educationCategoryId: optionalObjectId,
    authorityId: optionalObjectId,
    programId: optionalObjectId,
    parentLevelId: optionalObjectId,
    name: z.string().trim().min(1).max(200),
    code: z.string().trim().min(1).max(64).optional(),
    levelType: z.enum(ACADEMIC_LEVEL_TYPES as [string, ...string[]]).default('CLASS'),
    sortOrder: z.coerce.number().int().min(0).default(0),
    displayOrder: z.coerce.number().int().min(0).optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (!data.examId && !data.educationCategoryId) {
      ctx.addIssue({
        code: 'custom',
        message: 'educationCategoryId (or legacy examId) is required',
        path: ['educationCategoryId'],
      });
    }
  });

export const updateLevelV2Schema = z
  .object({
    name: z.string().trim().min(1).max(200).optional(),
    code: z.string().trim().min(1).max(64).optional(),
    levelType: z.enum(ACADEMIC_LEVEL_TYPES as [string, ...string[]]).optional(),
    authorityId: nullableObjectId,
    programId: nullableObjectId,
    parentLevelId: nullableObjectId,
    sortOrder: z.coerce.number().int().min(0).optional(),
    displayOrder: z.coerce.number().int().min(0).optional(),
    status: z.enum(ACADEMIC_ENTITY_STATUSES as [string, ...string[]]).optional(),
  })
  .strict();

// ─── Academic Sessions ──────────────────────────────────────────────────────

export const listSessionsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  search: z.string().trim().max(120).optional(),
  educationCategoryId: optionalObjectId,
  programId: optionalObjectId,
  status: z.enum(ACADEMIC_ENTITY_STATUSES as [string, ...string[]]).optional(),
});

export const createSessionSchema = z
  .object({
    name: z.string().trim().min(1).max(100),
    startYear: z.coerce.number().int().min(1950).max(2150),
    endYear: z.coerce.number().int().min(1950).max(2150),
    educationCategoryId: objectId,
    programId: optionalObjectId,
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.endYear < data.startYear) {
      ctx.addIssue({
        code: 'custom',
        message: 'endYear must be greater than or equal to startYear',
        path: ['endYear'],
      });
    }
  });

export const updateSessionSchema = z
  .object({
    name: z.string().trim().min(1).max(100).optional(),
    startYear: z.coerce.number().int().min(1950).max(2150).optional(),
    endYear: z.coerce.number().int().min(1950).max(2150).optional(),
    programId: nullableObjectId,
    status: z.enum(ACADEMIC_ENTITY_STATUSES as [string, ...string[]]).optional(),
  })
  .strict();

// ─── Subjects (v2 + legacy compatible) ──────────────────────────────────────

export const listSubjectsV2QuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  search: z.string().trim().max(200).optional(),
  examId: optionalObjectId,
  educationCategoryId: optionalObjectId,
  authorityId: optionalObjectId,
  programId: optionalObjectId,
  academicLevelId: optionalObjectId,
  stream: z.string().trim().max(80).optional(),
  status: z.enum(ACADEMIC_ENTITY_STATUSES as [string, ...string[]]).optional(),
});

export const createSubjectV2Schema = z
  .object({
    examId: optionalObjectId,
    educationCategoryId: optionalObjectId,
    authorityId: optionalObjectId,
    programId: optionalObjectId,
    academicLevelId: optionalObjectId,
    // Admin UI sends null for empty optional stream; treat null/'' as unset.
    stream: z.preprocess(
      (v) => (v === '' || v === null ? undefined : v),
      z.string().trim().max(80).optional()
    ),
    name: z.string().trim().min(1).max(200),
    slug: z.string().trim().min(1).max(200).optional(),
    code: z.string().trim().min(1).max(64).optional(),
    description: z.string().trim().max(5000).optional(),
    languages: z.array(z.string().trim().min(2).max(16)).max(20).default(['en']),
    displayOrder: z.coerce.number().int().min(0).default(0),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (!data.examId && !data.educationCategoryId) {
      ctx.addIssue({
        code: 'custom',
        message: 'educationCategoryId (or legacy examId) is required',
        path: ['educationCategoryId'],
      });
    }
  });

export const updateSubjectV2Schema = z
  .object({
    name: z.string().trim().min(1).max(200).optional(),
    code: z.string().trim().min(1).max(64).optional(),
    authorityId: nullableObjectId,
    programId: nullableObjectId,
    academicLevelId: nullableObjectId,
    stream: z.preprocess((v) => (v === '' ? null : v), z.string().trim().max(80).nullable().optional()),
    description: z.string().trim().max(5000).optional(),
    languages: z.array(z.string().trim().min(2).max(16)).max(20).optional(),
    displayOrder: z.coerce.number().int().min(0).optional(),
    status: z.enum(ACADEMIC_ENTITY_STATUSES as [string, ...string[]]).optional(),
  })
  .strict();
