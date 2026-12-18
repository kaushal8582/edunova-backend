import { z } from 'zod';
import {
  COGNITIVE_LEVELS,
  QUESTION_ASSET_KINDS,
  QUESTION_CONTENT_FORMATS,
  QUESTION_DIFFICULTIES,
  QUESTION_SOURCE_TYPES,
  QUESTION_STATUSES,
  QUESTION_TYPES,
  SOLUTION_SOURCES,
  SOLUTION_VERIFICATION_STATUSES,
} from '../../../constants/pyq.constants';
import { answerConfigurationSchema } from './answer-schemas';

const objectId = z.string().trim().min(1);

export const questionIdParamsSchema = z.object({ questionId: objectId });

const contentAssetSchema = z
  .object({
    assetId: objectId,
    type: z.enum(QUESTION_ASSET_KINDS as [string, ...string[]]),
    storageKey: z
      .string()
      .trim()
      .min(1)
      .max(512)
      .regex(/^[a-zA-Z0-9/_.:-]+$/),
    altText: z.string().trim().max(500).optional(),
  })
  .strict();

export const richContentSchema = z
  .object({
    format: z.enum(QUESTION_CONTENT_FORMATS as [string, ...string[]]).default('RICH_TEXT'),
    text: z.string().trim().min(1).max(100_000),
    assets: z.array(contentAssetSchema).max(50).default([]),
  })
  .strict();

const optionSchema = z
  .object({
    id: z.string().trim().min(1).max(64),
    content: richContentSchema,
    displayOrder: z.number().int().min(0).default(0),
  })
  .strict();

const officialMetaSchema = z
  .object({
    year: z.number().int().min(1900).max(2100),
    examName: z.string().trim().min(1).max(200),
    paperCode: z.string().trim().max(64).optional(),
    setCode: z.string().trim().max(64).optional(),
    originalSourceReference: z.string().trim().max(1000).optional(),
    originalQuestionNumber: z.string().trim().max(64).optional(),
  })
  .strict();

const sourceSchema = z
  .object({
    type: z.enum(QUESTION_SOURCE_TYPES as [string, ...string[]]).default('ADMIN_CREATED'),
    official: officialMetaSchema.optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.type === 'OFFICIAL_PYQ' && !data.official) {
      ctx.addIssue({
        code: 'custom',
        message: 'Official PYQ requires official provenance metadata',
        path: ['official'],
      });
    }
    if (data.type !== 'OFFICIAL_PYQ' && data.official) {
      ctx.addIssue({
        code: 'custom',
        message: 'Official metadata only allowed for OFFICIAL_PYQ',
        path: ['official'],
      });
    }
    if (data.type === 'AI_GENERATED' && data.official) {
      ctx.addIssue({
        code: 'custom',
        message: 'AI-generated questions cannot be labelled as official PYQ',
        path: ['type'],
      });
    }
  });

export const createQuestionSchema = z
  .object({
    examId: objectId.optional().nullable(),
    academicLevelId: objectId.optional().nullable(),
    syllabusId: objectId.optional().nullable(),
    subjectId: objectId,
    chapterId: objectId.optional().nullable(),
    topicIds: z.array(objectId).max(50).default([]),
    paperId: objectId.optional().nullable(),
    sectionId: objectId.optional().nullable(),
    questionNumber: z.string().trim().max(64).optional(),
    source: sourceSchema.default({ type: 'ADMIN_CREATED' }),
    questionType: z.enum(QUESTION_TYPES as [string, ...string[]]),
    content: richContentSchema,
    options: z.array(optionSchema).max(20).default([]),
    answerConfiguration: answerConfigurationSchema.optional(),
    marks: z.number().min(0).default(1),
    negativeMarks: z.number().min(0).default(0),
    difficulty: z.enum(QUESTION_DIFFICULTIES as [string, ...string[]]).default('MEDIUM'),
    estimatedTimeSeconds: z.number().int().min(1).optional(),
    tags: z.array(z.string().trim().min(1).max(64)).max(50).default([]),
    cognitiveLevel: z.enum(COGNITIVE_LEVELS as [string, ...string[]]).optional(),
    changeReason: z.string().trim().max(2000).optional(),
  })
  .strict();

export const updateQuestionSchema = createQuestionSchema
  .partial()
  .extend({
    subjectId: objectId.optional(),
    changeReason: z.string().trim().max(2000).optional(),
  })
  .strict();

export const listQuestionsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  examId: objectId.optional(),
  subjectId: objectId.optional(),
  chapterId: objectId.optional(),
  topicId: objectId.optional(),
  paperId: objectId.optional(),
  status: z.enum(QUESTION_STATUSES as [string, ...string[]]).optional(),
  questionType: z.enum(QUESTION_TYPES as [string, ...string[]]).optional(),
  difficulty: z.enum(QUESTION_DIFFICULTIES as [string, ...string[]]).optional(),
  sourceType: z.enum(QUESTION_SOURCE_TYPES as [string, ...string[]]).optional(),
  search: z.string().trim().max(200).optional(),
});

export const rejectQuestionSchema = z
  .object({
    reason: z.string().trim().min(1).max(2000),
  })
  .strict();

const solutionStepSchema = z
  .object({
    order: z.number().int().min(0),
    text: z.string().trim().min(1).max(20_000),
    mathLatex: z.string().trim().max(10_000).optional(),
    assetId: objectId.optional(),
  })
  .strict();

export const upsertSolutionSchema = z
  .object({
    correctAnswer: answerConfigurationSchema,
    explanation: richContentSchema.optional(),
    summary: z.string().trim().max(5000).optional(),
    steps: z.array(solutionStepSchema).max(100).default([]),
    alternativeMethods: z.array(solutionStepSchema).max(50).default([]),
    hints: z.array(z.string().trim().min(1).max(2000)).max(20).default([]),
    verificationStatus: z
      .enum(SOLUTION_VERIFICATION_STATUSES as [string, ...string[]])
      .optional(),
    source: z.enum(SOLUTION_SOURCES as [string, ...string[]]).default('ADMIN'),
  })
  .strict();

export type CreateQuestionInput = z.infer<typeof createQuestionSchema>;
export type UpdateQuestionInput = z.infer<typeof updateQuestionSchema>;
export type ListQuestionsQuery = z.infer<typeof listQuestionsQuerySchema>;
export type RejectQuestionInput = z.infer<typeof rejectQuestionSchema>;
export type UpsertSolutionInput = z.infer<typeof upsertSolutionSchema>;
