import { Types } from 'mongoose';
import { QuizAttemptStatus } from '../../../constants/quiz.constants';
import { ApiError } from '../../../utils/ApiError';
import { UserRole, UserStatus } from '../../shared/constants';
import { UserProfile } from '../../users/models/user-profile.model';
import { User } from '../../users/models/user.model';
import { QuizAnswer } from '../models/quiz-answer.model';
import { QuizAttempt } from '../models/quiz-attempt.model';
import { QuizQuestion } from '../models/quiz-question.model';
import { QuizResult } from '../models/quiz-result.model';
import { QuizSet } from '../models/quiz-set.model';
import { serializeQuestionForAdmin, serializeQuizSet } from '../utils/quiz-helpers';

export async function listAdminQuizAttempts(
  quizSetId: string,
  query: { page?: number; limit?: number; status?: string; search?: string }
) {
  const set = await QuizSet.findById(quizSetId).select('title').lean();
  if (!set) throw ApiError.notFound('Quiz set not found');

  const page = Math.max(1, query.page ?? 1);
  const limit = Math.min(100, Math.max(1, query.limit ?? 20));

  const filter: Record<string, unknown> = { quizSetId: new Types.ObjectId(quizSetId) };
  if (query.status) filter.status = query.status;

  if (query.search) {
    const regex = { $regex: query.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
    const [matchingProfiles, matchingUsers] = await Promise.all([
      UserProfile.find({ $or: [{ fullName: regex }, { displayName: regex }] })
        .select('userId')
        .lean(),
      User.find({ email: regex }).select('_id').lean(),
    ]);
    const ids = Array.from(
      new Set([
        ...matchingProfiles.map((p) => String(p.userId)),
        ...matchingUsers.map((u) => String(u._id)),
      ])
    ).map((id) => new Types.ObjectId(id));
    filter.studentId = { $in: ids };
  }

  const [attempts, total] = await Promise.all([
    QuizAttempt.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    QuizAttempt.countDocuments(filter),
  ]);

  const studentIds = Array.from(new Set(attempts.map((a) => String(a.studentId)))).map(
    (id) => new Types.ObjectId(id)
  );
  const [profiles, users] = await Promise.all([
    UserProfile.find({ userId: { $in: studentIds } })
      .select('userId fullName displayName')
      .lean(),
    User.find({ _id: { $in: studentIds } })
      .select('_id email')
      .lean(),
  ]);
  const profileMap = new Map(profiles.map((p) => [String(p.userId), p]));
  const userMap = new Map(users.map((u) => [String(u._id), u]));

  return {
    quizSetTitle: set.title,
    items: attempts.map((a) => {
      const sid = String(a.studentId);
      const prof = profileMap.get(sid);
      const usr = userMap.get(sid);
      return {
        id: String(a._id),
        quizSetId: String(a.quizSetId),
        quizSetTitle: set.title,
        studentId: sid,
        studentName: prof?.fullName || prof?.displayName || usr?.email?.split('@')[0] || 'Student',
        studentEmail: usr?.email || '',
        attemptNumber: a.attemptNumber,
        status: a.status,
        selectedLanguage: a.selectedLanguage,
        startedAt: a.startedAt,
        deadlineAt: a.deadlineAt,
        submittedAt: a.submittedAt ?? null,
        totalTimeSpentMs: a.totalTimeSpentMs ?? 0,
        obtainedMarks: a.score ?? 0,
        totalMarks: a.totalMarks ?? 0,
        correctCount: a.correctCount ?? 0,
        incorrectCount: a.incorrectCount ?? 0,
        skippedCount: a.skippedCount ?? 0,
        accuracy: a.accuracy ?? 0,
        passed: Boolean(a.passed),
      };
    }),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

export async function getAdminAttemptDetail(attemptId: string) {
  const attempt = await QuizAttempt.findById(attemptId).lean();
  if (!attempt) throw ApiError.notFound('Quiz attempt not found');

  const [set, questions, answers, profile, user] = await Promise.all([
    QuizSet.findById(attempt.quizSetId).lean(),
    QuizQuestion.find({ quizSetId: attempt.quizSetId }).sort({ order: 1 }).lean(),
    QuizAnswer.find({ attemptId: attempt._id }).lean(),
    UserProfile.findOne({ userId: attempt.studentId }).select('fullName displayName').lean(),
    User.findById(attempt.studentId).select('email').lean(),
  ]);

  if (!set) throw ApiError.notFound('Quiz set not found');

  const answerMap = new Map(answers.map((a) => [String(a.questionId), a]));
  const serializedQuestions = await Promise.all(questions.map(serializeQuestionForAdmin));

  return {
    attempt: {
      id: String(attempt._id),
      quizSetId: String(attempt.quizSetId),
      quizSetTitle: set.title,
      studentId: String(attempt.studentId),
      studentName:
        profile?.fullName || profile?.displayName || user?.email?.split('@')[0] || 'Student',
      studentEmail: user?.email || '',
      attemptNumber: attempt.attemptNumber,
      status: attempt.status,
      selectedLanguage: attempt.selectedLanguage,
      startedAt: attempt.startedAt,
      deadlineAt: attempt.deadlineAt,
      submittedAt: attempt.submittedAt ?? null,
      lastActivityAt: attempt.lastActivityAt,
      totalTimeSpentMs: attempt.totalTimeSpentMs ?? 0,
      obtainedMarks: attempt.score ?? 0,
      totalMarks: attempt.totalMarks ?? 0,
      correctCount: attempt.correctCount ?? 0,
      incorrectCount: attempt.incorrectCount ?? 0,
      skippedCount: attempt.skippedCount ?? 0,
      accuracy: attempt.accuracy ?? 0,
      passed: Boolean(attempt.passed),
    },
    questions: serializedQuestions.map((q) => {
      const ans = answerMap.get(q.id);
      return {
        ...q,
        answer: ans
          ? {
              selectedOptionId: ans.selectedOptionId ?? null,
              answerStatus: ans.answerStatus,
              isMarkedForReview: Boolean(ans.isMarkedForReview),
              isCorrect: ans.isCorrect ?? null,
              marksAwarded: ans.marksAwarded ?? 0,
              firstOpenedAt: ans.firstOpenedAt ?? null,
              lastOpenedAt: ans.lastOpenedAt ?? null,
              answeredAt: ans.answeredAt ?? null,
              totalTimeSpentMs: ans.totalTimeSpentMs ?? 0,
              visitCount: ans.viewSessions?.length ?? 0,
              viewSessions: ans.viewSessions ?? [],
            }
          : {
              selectedOptionId: null,
              answerStatus: 'UNVISITED',
              isMarkedForReview: false,
              isCorrect: null,
              marksAwarded: 0,
              firstOpenedAt: null,
              lastOpenedAt: null,
              answeredAt: null,
              totalTimeSpentMs: 0,
              visitCount: 0,
              viewSessions: [],
            },
      };
    }),
  };
}

export async function getAdminQuizSetAnalytics(quizSetId: string) {
  const set = await QuizSet.findById(quizSetId).lean();
  if (!set) throw ApiError.notFound('Quiz set not found');

  const setObjId = new Types.ObjectId(quizSetId);

  const [eligibleStudents, attemptStats, resultStats, questions, questionAgg] = await Promise.all([
    set.institutionId
      ? UserProfile.countDocuments({ 'education.institutionId': set.institutionId })
      : User.countDocuments({ role: UserRole.VIEWER, status: UserStatus.ACTIVE }),
    QuizAttempt.aggregate<{ _id: string; count: number }>([
      { $match: { quizSetId: setObjId } },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
    QuizResult.aggregate<{
      _id: null;
      count: number;
      avgScore: number;
      highestScore: number;
      lowestScore: number;
      avgTimeMs: number;
      avgAccuracy: number;
      passCount: number;
    }>([
      { $match: { quizSetId: setObjId } },
      {
        $group: {
          _id: null,
          count: { $sum: 1 },
          avgScore: { $avg: '$obtainedMarks' },
          highestScore: { $max: '$obtainedMarks' },
          lowestScore: { $min: '$obtainedMarks' },
          avgTimeMs: { $avg: '$totalTimeSpentMs' },
          avgAccuracy: { $avg: '$accuracy' },
          passCount: { $sum: { $cond: ['$passed', 1, 0] } },
        },
      },
    ]),
    QuizQuestion.find({ quizSetId: setObjId, isActive: true }).sort({ order: 1 }).lean(),
    QuizAnswer.aggregate<{
      _id: Types.ObjectId;
      responses: number;
      correct: number;
      incorrect: number;
      avgTimeMs: number;
      totalTimeMs: number;
    }>([
      { $match: { quizSetId: setObjId } },
      {
        $group: {
          _id: '$questionId',
          responses: { $sum: 1 },
          correct: { $sum: { $cond: [{ $eq: ['$isCorrect', true] }, 1, 0] } },
          incorrect: { $sum: { $cond: [{ $eq: ['$isCorrect', false] }, 1, 0] } },
          avgTimeMs: { $avg: '$totalTimeSpentMs' },
          totalTimeMs: { $sum: '$totalTimeSpentMs' },
        },
      },
    ]),
  ]);

  const statusMap = new Map(attemptStats.map((s) => [s._id, s.count]));
  const totalStarted = attemptStats.reduce((sum, s) => sum + s.count, 0);
  const submitted = statusMap.get(QuizAttemptStatus.SUBMITTED) ?? 0;
  const autoSubmitted = statusMap.get(QuizAttemptStatus.AUTO_SUBMITTED) ?? 0;
  const inProgress = statusMap.get(QuizAttemptStatus.IN_PROGRESS) ?? 0;
  const completedAttempts = submitted + autoSubmitted;

  const rStat = resultStats[0];
  const qMap = new Map(questionAgg.map((q) => [String(q._id), q]));

  const questionAnalytics = questions.map((q) => {
    const agg = qMap.get(String(q._id));
    const correct = agg?.correct ?? 0;
    const incorrect = agg?.incorrect ?? 0;
    const denominator = Math.max(completedAttempts, agg?.responses ?? 0);
    const skipped = Math.max(0, denominator - correct - incorrect);
    const pct = (n: number) =>
      denominator > 0 ? Math.round((n / denominator) * 10000) / 100 : 0;

    return {
      questionId: String(q._id),
      order: q.order,
      questionTextEn: q.questionText?.en || '',
      questionTextHi: q.questionText?.hi || '',
      marks: q.marks,
      avgTimeMs: Math.round(agg?.avgTimeMs ?? 0),
      correctCount: correct,
      incorrectCount: incorrect,
      skippedCount: skipped,
      correctPercentage: pct(correct),
      incorrectPercentage: pct(incorrect),
      skippedPercentage: pct(skipped),
    };
  });

  const mostSkippedQuestions = [...questionAnalytics]
    .sort((a, b) => b.skippedPercentage - a.skippedPercentage)
    .slice(0, 5);

  return {
    set: serializeQuizSet(set),
    summary: {
      totalEligibleStudents: eligibleStudents,
      totalStartedAttempts: totalStarted,
      activeAttempts: inProgress,
      completedAttempts,
      manualSubmittedAttempts: submitted,
      autoSubmittedAttempts: autoSubmitted,
      averageScore: rStat ? Math.round(rStat.avgScore * 100) / 100 : 0,
      highestScore: rStat ? Math.round(rStat.highestScore * 100) / 100 : 0,
      lowestScore: rStat ? Math.round(rStat.lowestScore * 100) / 100 : 0,
      averageCompletionTimeMs: rStat ? Math.round(rStat.avgTimeMs) : 0,
      averageAccuracy: rStat ? Math.round(rStat.avgAccuracy * 100) / 100 : 0,
      passRate:
        rStat && rStat.count > 0
          ? Math.round((rStat.passCount / rStat.count) * 10000) / 100
          : 0,
    },
    questionAnalytics,
    mostSkippedQuestions,
  };
}
