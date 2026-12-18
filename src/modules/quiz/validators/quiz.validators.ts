import { z } from 'zod';
import {
  ANSWER_REVIEW_POLICIES,
  EXPLANATION_VISIBILITIES,
  QUIZ_AVAILABILITY_STATUSES,
  QUIZ_DIFFICULTIES,
  QUIZ_LANGUAGES,
  QUIZ_QUESTION_TYPES,
  QUIZ_SET_STATUSES,
  RESULT_VISIBILITIES,
} from '../../../constants/quiz.constants';

const objectIdSchema = z
  .string()
  .trim()
  .regex(/^[a-fA-F0-9]{24}$/, 'Must be a valid ObjectId');

const optionalObjectId = z.preprocess(
  (v) => (v === '' || v === null || v === undefined ? undefined : v),
  objectIdSchema.optional()
);

const nullableObjectId = z.preprocess(
  (v) => (v === '' ? null : v),
  objectIdSchema.nullable().optional()
);

const isoDateSchema = z.preprocess(
  (v) => (v instanceof Date ? v.toISOString() : v),
  z.string().refine((s) => !Number.isNaN(Date.parse(s)), 'Invalid ISO date-time')
);

const bilingualTextSchema = z.object({
  en: z.string().trim().max(5000).default(''),
  hi: z.string().trim().max(5000).default(''),
});

export const quizSetIdParamsSchema = z.object({
  setId: objectIdSchema,
});

export const quizQuestionParamsSchema = z.object({
  setId: objectIdSchema,
  questionId: objectIdSchema,
});

export const quizOptionImageParamsSchema = z.object({
  setId: objectIdSchema,
  questionId: objectIdSchema,
  optionId: z.string().trim().min(1).max(120),
});

export const attemptIdParamsSchema = z.object({
  attemptId: objectIdSchema,
});

export const attemptAnswerParamsSchema = z.object({
  attemptId: objectIdSchema,
  questionId: objectIdSchema,
});

const subjectIdsSchema = z
  .array(objectIdSchema)
  .max(30)
  .optional();

/** Normalize subjectId + subjectIds into a unique ordered list (primary first). */
export function normalizeQuizSubjectIds(input: {
  subjectId?: string | null;
  subjectIds?: string[] | null;
}): string[] {
  const fromArray = Array.isArray(input.subjectIds)
    ? input.subjectIds.map(String).filter(Boolean)
    : [];
  const primary = input.subjectId ? String(input.subjectId) : '';
  const ordered = primary ? [primary, ...fromArray.filter((id) => id !== primary)] : fromArray;
  return [...new Set(ordered)];
}

export const createQuizSetSchema = z
  .object({
    title: z.string().trim().min(2).max(240),
    description: z.string().trim().max(2000).optional().default(''),
    instructions: z.string().trim().max(4000).optional().default(''),
    educationCategoryId: objectIdSchema,
    authorityId: objectIdSchema,
    institutionId: nullableObjectId,
    programId: nullableObjectId,
    academicLevelId: nullableObjectId,
    academicSessionId: nullableObjectId,
    subjectId: optionalObjectId,
    subjectIds: subjectIdsSchema,
    isMixedSubjects: z.boolean().optional(),
    chapterId: nullableObjectId,
    difficulty: z.enum(QUIZ_DIFFICULTIES as [string, ...string[]]).default('MIXED'),
    passingMarks: z.coerce.number().min(0).default(0),
    positiveMarks: z.coerce.number().min(0).default(1),
    negativeMarkingEnabled: z.boolean().default(false),
    negativeMarks: z.coerce.number().min(0).default(0),
    maxAttempts: z.coerce.number().int().min(1).max(50).default(1),
    allowQuestionNavigation: z.boolean().default(true),
    allowMarkForReview: z.boolean().default(true),
    allowAnswerReview: z.boolean().default(true),
    resultVisibility: z
      .enum(RESULT_VISIBILITIES as [string, ...string[]])
      .default('IMMEDIATE'),
    answerReviewPolicy: z
      .enum(ANSWER_REVIEW_POLICIES as [string, ...string[]])
      .default('AFTER_SUBMIT'),
    explanationVisibility: z
      .enum(EXPLANATION_VISIBILITIES as [string, ...string[]])
      .default('AFTER_SUBMIT'),
    defaultLanguage: z.enum(QUIZ_LANGUAGES as [string, ...string[]]).default('en'),
    requireBothLanguages: z.boolean().default(false),
    startAt: isoDateSchema,
    endAt: isoDateSchema,
    timezone: z.string().trim().min(1).max(64).default('Asia/Kolkata'),
  })
  .transform((d) => {
    const subjectIds = d.isMixedSubjects ? [] : normalizeQuizSubjectIds(d);
    return {
      ...d,
      subjectId: subjectIds[0] ?? null,
      subjectIds,
      isMixedSubjects: Boolean(d.isMixedSubjects) || subjectIds.length > 1,
    };
  })
  .refine((d) => new Date(d.endAt).getTime() > new Date(d.startAt).getTime(), {
    message: 'endAt must be later than startAt',
    path: ['endAt'],
  });

export const updateQuizSetSchema = z
  .object({
    title: z.string().trim().min(2).max(240).optional(),
    description: z.string().trim().max(2000).optional(),
    instructions: z.string().trim().max(4000).optional(),
    educationCategoryId: objectIdSchema.optional(),
    authorityId: objectIdSchema.optional(),
    institutionId: nullableObjectId,
    programId: nullableObjectId,
    academicLevelId: nullableObjectId,
    academicSessionId: nullableObjectId,
    subjectId: nullableObjectId,
    subjectIds: subjectIdsSchema,
    isMixedSubjects: z.boolean().optional(),
    chapterId: nullableObjectId,
    difficulty: z.enum(QUIZ_DIFFICULTIES as [string, ...string[]]).optional(),
    passingMarks: z.coerce.number().min(0).optional(),
    positiveMarks: z.coerce.number().min(0).optional(),
    negativeMarkingEnabled: z.boolean().optional(),
    negativeMarks: z.coerce.number().min(0).optional(),
    maxAttempts: z.coerce.number().int().min(1).max(50).optional(),
    allowQuestionNavigation: z.boolean().optional(),
    allowMarkForReview: z.boolean().optional(),
    allowAnswerReview: z.boolean().optional(),
    resultVisibility: z.enum(RESULT_VISIBILITIES as [string, ...string[]]).optional(),
    answerReviewPolicy: z.enum(ANSWER_REVIEW_POLICIES as [string, ...string[]]).optional(),
    explanationVisibility: z.enum(EXPLANATION_VISIBILITIES as [string, ...string[]]).optional(),
    defaultLanguage: z.enum(QUIZ_LANGUAGES as [string, ...string[]]).optional(),
    requireBothLanguages: z.boolean().optional(),
    startAt: isoDateSchema.optional(),
    endAt: isoDateSchema.optional(),
    timezone: z.string().trim().min(1).max(64).optional(),
    forceReschedule: z.boolean().optional(),
  })
  .transform((d) => {
    if (
      d.subjectId === undefined &&
      d.subjectIds === undefined &&
      d.isMixedSubjects === undefined
    ) {
      return d;
    }
    const mixed = Boolean(d.isMixedSubjects);
    const subjectIds = mixed ? [] : normalizeQuizSubjectIds(d);
    return {
      ...d,
      subjectId: subjectIds[0] ?? null,
      subjectIds,
      isMixedSubjects: mixed || subjectIds.length > 1,
    };
  })
  .refine(
    (d) =>
      !(d.startAt && d.endAt) || new Date(d.endAt).getTime() > new Date(d.startAt).getTime(),
    {
      message: 'endAt must be later than startAt',
      path: ['endAt'],
    }
  );

export const listAdminQuizSetsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(120).optional(),
  educationCategoryId: optionalObjectId,
  authorityId: optionalObjectId,
  programId: optionalObjectId,
  academicLevelId: optionalObjectId,
  subjectId: optionalObjectId,
  status: z
    .enum([
      ...QUIZ_SET_STATUSES,
      ...QUIZ_AVAILABILITY_STATUSES,
    ] as [string, ...string[]])
    .optional(),
  startFrom: isoDateSchema.optional(),
  startTo: isoDateSchema.optional(),
});

const optionInputSchema = z.object({
  optionId: z.string().trim().min(1).max(120).optional(),
  text: bilingualTextSchema,
  order: z.coerce.number().int().min(1).optional(),
});

export const createQuizQuestionSchema = z.object({
  questionType: z.enum(QUIZ_QUESTION_TYPES as [string, ...string[]]).default('MCQ_SINGLE'),
  questionText: bilingualTextSchema,
  options: z.array(optionInputSchema).min(2, 'At least two options are required').max(10),
  /** Either an existing optionId or the 0-based index / client optionId matching one of options[]. */
  correctOptionId: z.string().trim().min(1).optional(),
  correctOptionIndex: z.coerce.number().int().min(0).optional(),
  explanation: bilingualTextSchema.optional().default({ en: '', hi: '' }),
  marks: z.coerce.number().min(0).optional(),
  negativeMarks: z.preprocess(
    (v) => (v === '' || v === null || v === undefined ? null : v),
    z.coerce.number().min(0).nullable().optional()
  ),
  order: z.coerce.number().int().min(1).optional(),
  isActive: z.boolean().optional().default(true),
});

export const updateQuizQuestionSchema = z.object({
  questionType: z.enum(QUIZ_QUESTION_TYPES as [string, ...string[]]).optional(),
  questionText: bilingualTextSchema.optional(),
  options: z.array(optionInputSchema).min(2).max(10).optional(),
  correctOptionId: z.string().trim().min(1).optional(),
  correctOptionIndex: z.coerce.number().int().min(0).optional(),
  explanation: bilingualTextSchema.optional(),
  marks: z.coerce.number().min(0).optional(),
  negativeMarks: z.preprocess(
    (v) => (v === '' || v === null || v === undefined ? null : v),
    z.coerce.number().min(0).nullable().optional()
  ),
  order: z.coerce.number().int().min(1).optional(),
  isActive: z.boolean().optional(),
});

export const reorderQuizQuestionsSchema = z.object({
  orderedQuestionIds: z.array(objectIdSchema).min(1),
});

export const listAdminAttemptsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: z.string().trim().optional(),
  search: z.string().trim().max(120).optional(),
});

// ─── Student validators ──────────────────────────────────────────────────────

export const listStudentQuizSetsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(120).optional(),
  educationCategoryId: optionalObjectId,
  authorityId: optionalObjectId,
  programId: optionalObjectId,
  academicLevelId: optionalObjectId,
  subjectId: optionalObjectId,
  availability: z.enum(QUIZ_AVAILABILITY_STATUSES as [string, ...string[]]).optional(),
});

export const startQuizAttemptBodySchema = z.object({
  language: z.enum(QUIZ_LANGUAGES as [string, ...string[]]).optional(),
});

export const getAttemptQuerySchema = z.object({
  lang: z.enum(QUIZ_LANGUAGES as [string, ...string[]]).optional(),
});

export const saveQuizAnswerBodySchema = z.object({
  selectedOptionId: z.preprocess(
    (v) => (v === '' ? null : v),
    z.string().trim().min(1).max(120).nullable().optional()
  ),
  isMarkedForReview: z.boolean().optional(),
});

export const leaderboardQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  scope: z.enum(['subject', 'level', 'program', 'overall']).optional(),
  scopeId: optionalObjectId,
});
