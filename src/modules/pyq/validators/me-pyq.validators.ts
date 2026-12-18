import { z } from 'zod';
import { QUESTION_REPORT_REASONS } from '../../../constants/pyq.constants';

const objectId = z.string().trim().min(1);

export const meQuestionIdParamsSchema = z.object({ questionId: objectId });

export const createBookmarkSchema = z
  .object({
    questionId: objectId,
    note: z.string().trim().max(2000).optional(),
  })
  .strict();

export const createReportSchema = z
  .object({
    reason: z.enum(QUESTION_REPORT_REASONS as [string, ...string[]]),
    description: z.string().trim().max(5000).optional(),
  })
  .strict();

export const historyQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const weakTopicsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(10),
});

export type CreateBookmarkInput = z.infer<typeof createBookmarkSchema>;
export type CreateReportInput = z.infer<typeof createReportSchema>;
export type HistoryQuery = z.infer<typeof historyQuerySchema>;
export type WeakTopicsQuery = z.infer<typeof weakTopicsQuerySchema>;
