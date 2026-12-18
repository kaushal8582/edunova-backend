import { z } from 'zod';
import { QUESTION_PAPER_STATUSES } from '../../../constants/pyq.constants';

const objectId = z.string().trim().min(1);
const optionalObjectId = z.preprocess(
  (v) => (v === '' || v === null || v === 'null' ? undefined : v),
  objectId.optional()
);
const nullableObjectId = z.preprocess(
  (v) => (v === '' || v === 'null' ? null : v),
  objectId.nullable().optional()
);
const optionalInt = z.preprocess(
  (v) => (v === '' || v === null || v === undefined ? undefined : v),
  z.coerce.number().int().optional()
);
const optionalNumber = z.preprocess(
  (v) => (v === '' || v === null || v === undefined ? undefined : v),
  z.coerce.number().optional()
);
const optionalDate = z.preprocess(
  (v) => (v === '' || v === null || v === undefined ? undefined : v),
  z.coerce.date().optional()
);
const optionalString = z.preprocess(
  (v) => (v === '' || v === null || v === undefined ? undefined : String(v).trim()),
  z.string().optional()
);

export const pyqPaperIdParamsSchema = z.object({ id: objectId });

export const uploadPyqPaperSchema = z.object({
  title: z.string().trim().min(1, 'Title is required').max(500),
  description: optionalString.pipe(z.string().max(10_000).optional()),
  educationCategoryId: objectId,
  authorityId: optionalObjectId,
  institutionId: nullableObjectId,
  programId: optionalObjectId,
  academicLevelId: optionalObjectId,
  academicSessionId: optionalObjectId,
  subjectId: optionalObjectId,
  stream: optionalString.pipe(z.string().max(80).optional()),
  paperYear: z.coerce.number().int().min(1900).max(2100),
  examType: optionalString.pipe(z.string().max(120).optional()),
  examSession: optionalString.pipe(z.string().max(120).optional()),
  examStage: optionalString.pipe(z.string().max(120).optional()),
  examDate: optionalDate,
  shift: optionalString.pipe(z.string().max(64).optional()),
  paperCode: optionalString.pipe(z.string().max(64).optional()),
  setCode: optionalString.pipe(z.string().max(64).optional()),
  language: optionalString.pipe(z.string().min(2).max(16).optional()),
  totalMarks: optionalNumber.pipe(z.number().min(0).optional()),
  durationMinutes: optionalInt.pipe(z.number().int().min(1).optional()),
  instructions: optionalString.pipe(z.string().max(20_000).optional()),
  status: z.enum(['DRAFT', 'PUBLISHED']).optional(),
});

export const updatePyqPaperSchema = z.object({
  title: optionalString.pipe(z.string().min(1).max(500).optional()),
  description: optionalString.pipe(z.string().max(10_000).optional()),
  educationCategoryId: optionalObjectId,
  authorityId: nullableObjectId,
  institutionId: nullableObjectId,
  programId: nullableObjectId,
  academicLevelId: nullableObjectId,
  academicSessionId: nullableObjectId,
  subjectId: nullableObjectId,
  stream: z.preprocess((v) => (v === '' || v === 'null' ? null : v), z.string().trim().max(80).nullable().optional()),
  paperYear: optionalInt.pipe(z.number().int().min(1900).max(2100).optional()),
  examType: optionalString.pipe(z.string().max(120).optional()),
  examSession: optionalString.pipe(z.string().max(120).optional()),
  examStage: optionalString.pipe(z.string().max(120).optional()),
  examDate: optionalDate,
  shift: optionalString.pipe(z.string().max(64).optional()),
  paperCode: optionalString.pipe(z.string().max(64).optional()),
  setCode: optionalString.pipe(z.string().max(64).optional()),
  language: optionalString.pipe(z.string().min(2).max(16).optional()),
  totalMarks: optionalNumber.pipe(z.number().min(0).optional()),
  durationMinutes: optionalInt.pipe(z.number().int().min(1).optional()),
  instructions: optionalString.pipe(z.string().max(20_000).optional()),
  needsAdminReview: z.preprocess(
    (v) => (v === 'true' ? true : v === 'false' ? false : v),
    z.boolean().optional()
  ),
});

export const publishPyqPaperBodySchema = z
  .object({
    publish: z.boolean().default(true),
  })
  .optional()
  .default({ publish: true });

export const adminListPyqsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: optionalString.pipe(z.string().max(200).optional()),
  educationCategoryId: optionalObjectId,
  authorityId: optionalObjectId,
  institutionId: optionalObjectId,
  programId: optionalObjectId,
  academicLevelId: optionalObjectId,
  academicSessionId: optionalObjectId,
  subjectId: optionalObjectId,
  stream: optionalString.pipe(z.string().max(80).optional()),
  paperYear: optionalInt.pipe(z.number().int().min(1900).max(2100).optional()),
  status: z.enum(QUESTION_PAPER_STATUSES as [string, ...string[]]).optional(),
  needsAdminReview: z.preprocess(
    (v) => (v === 'true' ? true : v === 'false' ? false : undefined),
    z.boolean().optional()
  ),
});

export const studentPyqFiltersQuerySchema = z.object({
  educationCategoryId: optionalObjectId,
  authorityId: optionalObjectId,
  institutionId: optionalObjectId,
  programId: optionalObjectId,
  academicLevelId: optionalObjectId,
  academicSessionId: optionalObjectId,
  stream: optionalString.pipe(z.string().max(80).optional()),
  subjectId: optionalObjectId,
});

export const studentListPyqsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: optionalString.pipe(z.string().max(200).optional()),
  educationCategoryId: optionalObjectId,
  authorityId: optionalObjectId,
  institutionId: optionalObjectId,
  programId: optionalObjectId,
  academicLevelId: optionalObjectId,
  academicSessionId: optionalObjectId,
  subjectId: optionalObjectId,
  stream: optionalString.pipe(z.string().max(80).optional()),
  paperYear: optionalInt.pipe(z.number().int().min(1900).max(2100).optional()),
  examStage: optionalString.pipe(z.string().max(120).optional()),
  examSession: optionalString.pipe(z.string().max(120).optional()),
  shift: optionalString.pipe(z.string().max(64).optional()),
});
