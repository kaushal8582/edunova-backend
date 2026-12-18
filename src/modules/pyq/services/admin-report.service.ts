import { Types } from 'mongoose';
import {
  QuestionReportStatus,
  type QuestionReportStatus as QuestionReportStatusValue,
} from '../../../constants/pyq.constants';
import { ApiError } from '../../../utils/ApiError';
import { QuestionReport } from '../models/question-report.model';
import type { ListReportsQuery, ReviewReportInput } from '../validators/admin-report.validators';

function serializeReport(doc: {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  questionId: Types.ObjectId;
  questionVersion?: number;
  reason: string;
  description?: string;
  status: string;
  reviewedBy?: Types.ObjectId;
  reviewedAt?: Date;
  reviewNote?: string;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: doc._id.toString(),
    userId: doc.userId.toString(),
    questionId: doc.questionId.toString(),
    questionVersion: doc.questionVersion ?? null,
    reason: doc.reason,
    description: doc.description ?? null,
    status: doc.status,
    reviewedBy: doc.reviewedBy?.toString() ?? null,
    reviewedAt: doc.reviewedAt ?? null,
    reviewNote: doc.reviewNote ?? null,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

export async function listReports(query: ListReportsQuery) {
  const filter: Record<string, unknown> = {};
  if (query.status) filter.status = query.status;
  if (query.questionId) {
    if (!Types.ObjectId.isValid(query.questionId)) {
      throw ApiError.badRequest('Invalid questionId');
    }
    filter.questionId = query.questionId;
  }

  const skip = (query.page - 1) * query.limit;
  const [items, total] = await Promise.all([
    QuestionReport.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(query.limit)
      .lean(),
    QuestionReport.countDocuments(filter),
  ]);

  return {
    items: items.map(serializeReport),
    page: query.page,
    limit: query.limit,
    total,
  };
}

export async function reviewReport(params: {
  adminId: string;
  reportId: string;
  input: ReviewReportInput;
}) {
  if (!Types.ObjectId.isValid(params.reportId)) {
    throw ApiError.badRequest('Invalid reportId');
  }

  const report = await QuestionReport.findById(params.reportId);
  if (!report) throw ApiError.notFound('Report not found');

  if (
    report.status === QuestionReportStatus.RESOLVED ||
    report.status === QuestionReportStatus.DISMISSED
  ) {
    throw ApiError.conflict('Report already closed');
  }

  report.status = params.input.status as QuestionReportStatusValue;
  report.reviewedBy = new Types.ObjectId(params.adminId);
  report.reviewedAt = new Date();
  if (params.input.reviewNote !== undefined) {
    report.reviewNote = params.input.reviewNote;
  }
  await report.save();

  return serializeReport(report.toObject());
}
