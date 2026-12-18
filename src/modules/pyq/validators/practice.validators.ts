import { z } from 'zod';
import {
  PRACTICE_MODES,
  PRACTICE_TEST_TYPES,
  QUESTION_DIFFICULTIES,
} from '../../../constants/pyq.constants';

const objectId = z.string().trim().min(1);

export const sessionIdParamsSchema = z.object({ sessionId: objectId });
export const sessionAnswerParamsSchema = z.object({
  sessionId: objectId,
  questionId: objectId,
});
export const practiceQuestionIdParamsSchema = z.object({ questionId: objectId });

const studentAnswerSchema = z
  .object({
    selectedOptionIds: z.array(z.string().trim().min(1).max(64)).max(20).optional(),
    value: z.union([z.number(), z.string(), z.boolean()]).optional(),
    text: z.string().trim().max(50_000).optional(),
    pairs: z
      .array(
        z
          .object({
            leftId: z.string().trim().min(1).max(64),
            rightId: z.string().trim().min(1).max(64),
          })
          .strict()
      )
      .max(50)
      .optional(),
  })
  .strict();

export const createPracticeSessionSchema = z
  .object({
    testType: z.enum(PRACTICE_TEST_TYPES as [string, ...string[]]),
    mode: z.enum(PRACTICE_MODES as [string, ...string[]]).default('EXAM'),
    examId: objectId.optional(),
    subjectId: objectId.optional(),
    chapterId: objectId.optional(),
    topicIds: z.array(objectId).max(50).default([]),
    chapterIds: z.array(objectId).max(50).default([]),
    paperId: objectId.optional(),
    yearFrom: z.number().int().min(1900).max(2100).optional(),
    yearTo: z.number().int().min(1900).max(2100).optional(),
    difficulty: z.enum(QUESTION_DIFFICULTIES as [string, ...string[]]).optional(),
    questionCount: z.number().int().min(1).max(200).default(10),
    durationSeconds: z.number().int().min(60).max(86_400).optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.testType === 'FULL_PAPER' || data.testType === 'MOCK_TEST') {
      if (!data.paperId && data.testType === 'FULL_PAPER') {
        ctx.addIssue({
          code: 'custom',
          message: 'paperId is required for FULL_PAPER',
          path: ['paperId'],
        });
      }
    }
    if (data.testType === 'CHAPTER_PRACTICE' && !data.chapterId && !data.chapterIds?.length) {
      ctx.addIssue({
        code: 'custom',
        message: 'chapterId (or chapterIds) is required for CHAPTER_PRACTICE',
        path: ['chapterId'],
      });
    }
    if (data.yearFrom && data.yearTo && data.yearTo < data.yearFrom) {
      ctx.addIssue({
        code: 'custom',
        message: 'yearTo must be >= yearFrom',
        path: ['yearTo'],
      });
    }
  });

export const saveAnswerSchema = z
  .object({
    answer: studentAnswerSchema.nullable().optional(),
    timeSpentSeconds: z.number().int().min(0).max(86_400).optional(),
    markForReview: z.boolean().optional(),
    clearAnswer: z.boolean().optional(),
  })
  .strict();

export type CreatePracticeSessionInput = z.infer<typeof createPracticeSessionSchema>;
export type SaveAnswerInput = z.infer<typeof saveAnswerSchema>;
