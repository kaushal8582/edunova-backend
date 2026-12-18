import type { Request } from 'express';
import { asyncHandler } from '../../../utils/asyncHandler';
import { sendSuccess } from '../../../utils/ApiResponse';
import * as reportService from '../services/admin-report.service';
import type {
  ListReportsQuery,
  ReviewReportInput,
} from '../validators/admin-report.validators';

export const listReports = asyncHandler(async (req: Request, res) => {
  const data = await reportService.listReports(req.query as unknown as ListReportsQuery);
  return sendSuccess(res, 200, 'Question reports retrieved', data);
});

export const reviewReport = asyncHandler(async (req: Request, res) => {
  const data = await reportService.reviewReport({
    adminId: req.user!.id,
    reportId: String(req.params.reportId),
    input: req.body as ReviewReportInput,
  });
  return sendSuccess(res, 200, 'Question report updated', data);
});
