import {
  QuestionReportStatus,
  QuestionStatus,
  type QuestionReportReason as QuestionReportReasonValue,
} from '../../../constants/pyq.constants';
import { ApiError } from '../../../utils/ApiError';
import { isDuplicateKeyError, isValidObjectId } from '../../../utils/mongo';
import { Question } from '../models/question.model';
import { QuestionReport } from '../models/question-report.model';
import { UserQuestionBookmark } from '../models/user-question-bookmark.model';
import { serializeQuestionViewer } from '../utils/serializers';
import { assertValidQuestionId } from './analytics.service';

export async function addBookmark(params: {
  userId: string;
  questionId: string;
  note?: string;
}) {
  await assertValidQuestionId(params.questionId);
  const question = await Question.findById(params.questionId).lean();
  if (!question || question.status !== QuestionStatus.PUBLISHED) {
    throw ApiError.badRequest('Only published questions can be bookmarked');
  }

  try {
    const bookmark = await UserQuestionBookmark.create({
      userId: params.userId,
      questionId: params.questionId,
      questionVersion: question.currentVersion ?? 1,
      note: params.note,
    });
    return {
      id: bookmark._id.toString(),
      questionId: bookmark.questionId.toString(),
      questionVersion: bookmark.questionVersion ?? null,
      note: bookmark.note ?? null,
      createdAt: bookmark.createdAt,
    };
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw ApiError.conflict('Question already bookmarked');
    }
    throw error;
  }
}

export async function listBookmarks(userId: string) {
  const bookmarks = await UserQuestionBookmark.find({ userId })
    .sort({ createdAt: -1 })
    .lean();
  const questionIds = bookmarks.map((b) => b.questionId);
  const questions = await Question.find({
    _id: { $in: questionIds },
    status: QuestionStatus.PUBLISHED,
  }).lean();
  const qMap = new Map(questions.map((q) => [q._id.toString(), q]));

  return {
    items: bookmarks.map((b) => {
      const q = qMap.get(b.questionId.toString());
      return {
        id: b._id.toString(),
        questionId: b.questionId.toString(),
        questionVersion: b.questionVersion ?? null,
        note: b.note ?? null,
        createdAt: b.createdAt,
        question: q ? serializeQuestionViewer(q) : null,
      };
    }),
  };
}

export async function removeBookmark(userId: string, questionId: string) {
  if (!isValidObjectId(questionId)) throw ApiError.badRequest('Invalid question id');
  const result = await UserQuestionBookmark.deleteOne({ userId, questionId });
  if (result.deletedCount === 0) {
    throw ApiError.notFound('Bookmark not found');
  }
  return { deleted: true, questionId };
}

export async function reportQuestion(params: {
  userId: string;
  questionId: string;
  reason: string;
  description?: string;
}) {
  await assertValidQuestionId(params.questionId);
  const question = await Question.findById(params.questionId).lean();
  if (!question) throw ApiError.notFound('Question not found');

  const report = await QuestionReport.create({
    userId: params.userId,
    questionId: params.questionId,
    questionVersion: question.currentVersion ?? 1,
    reason: params.reason as QuestionReportReasonValue,
    description: params.description,
    status: QuestionReportStatus.OPEN,
  });

  return {
    id: report._id.toString(),
    questionId: report.questionId.toString(),
    reason: report.reason,
    description: report.description ?? null,
    status: report.status,
    createdAt: report.createdAt,
  };
}
