import { z } from 'zod';
import { QUESTION_REPORT_STATUSES } from '../../../constants/pyq.constants';

const objectId = z.string().trim().min(1);

export const reportIdParamsSchema = z.object({ reportId: objectId });

export const listReportsQuerySchema = z.object({
  status: z.enum(QUESTION_REPORT_STATUSES as [string, ...string[]]).optional(),
  questionId: objectId.optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const reviewReportSchema = z
  .object({
    status: z.enum(['UNDER_REVIEW', 'RESOLVED', 'DISMISSED'] as [string, ...string[]]),
    reviewNote: z.string().trim().max(2000).optional(),
  })
  .strict();

export type ListReportsQuery = z.infer<typeof listReportsQuerySchema>;
export type ReviewReportInput = z.infer<typeof reviewReportSchema>;
