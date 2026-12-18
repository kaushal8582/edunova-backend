import { TestAttemptStatus } from '../../../constants/pyq.constants';
import { Question } from '../models/question.model';
import { QuestionAttempt } from '../models/question-attempt.model';
import { TestAttempt } from '../models/test-attempt.model';
import { UserQuestionStats } from '../models/user-question-stats.model';
import { UserTopicStats } from '../models/user-topic-stats.model';
import { PyqTopic } from '../models/topic.model';
import { PyqSubject } from '../models/subject.model';
import { PyqChapter } from '../models/chapter.model';
import { isValidObjectId } from '../../../utils/mongo';
import { ApiError } from '../../../utils/ApiError';

function recalcAccuracy(correct: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((correct / total) * 10000) / 100;
}

/**
 * Apply attempt outcomes to aggregated stats at most once (idempotent).
 */
export async function applyAttemptStats(attemptId: string): Promise<void> {
  const claimed = await TestAttempt.findOneAndUpdate(
    {
      _id: attemptId,
      status: TestAttemptStatus.EVALUATED,
      statsApplied: false,
    },
    { $set: { statsApplied: true } },
    { returnDocument: 'after' }
  );
  if (!claimed) return;

  const qAttempts = await QuestionAttempt.find({ testAttemptId: claimed._id }).lean();
  const now = claimed.submittedAt ?? new Date();
  const questionIds = qAttempts.map((qa) => qa.questionId);
  const questions = await Question.find({ _id: { $in: questionIds } }).lean();
  const questionMap = new Map(questions.map((q) => [q._id.toString(), q]));

  for (const qa of qAttempts) {
    if (qa.isCorrect == null && qa.answer == null) continue;

    const question = questionMap.get(qa.questionId.toString());
    if (!question) continue;

    const scored = qa.isCorrect === true || qa.isCorrect === false;
    if (!scored) continue;

    const correctInc = qa.isCorrect === true ? 1 : 0;
    const incorrectInc = qa.isCorrect === false ? 1 : 0;
    const time = qa.timeSpentSeconds || 0;

    const existing = await UserQuestionStats.findOne({
      userId: claimed.userId,
      questionId: qa.questionId,
    });

    const totalAttempts = (existing?.totalAttempts ?? 0) + 1;
    const correctAttempts = (existing?.correctAttempts ?? 0) + correctInc;
    const incorrectAttempts = (existing?.incorrectAttempts ?? 0) + incorrectInc;
    const totalTimeSeconds = (existing?.totalTimeSeconds ?? 0) + time;

    await UserQuestionStats.findOneAndUpdate(
      { userId: claimed.userId, questionId: qa.questionId },
      {
        $set: {
          examId: question.examId,
          subjectId: question.subjectId,
          chapterId: question.chapterId,
          topicIds: question.topicIds ?? [],
          totalAttempts,
          correctAttempts,
          incorrectAttempts,
          accuracy: recalcAccuracy(correctAttempts, totalAttempts),
          totalTimeSeconds,
          averageTimeSeconds:
            totalAttempts > 0 ? Math.round((totalTimeSeconds / totalAttempts) * 100) / 100 : 0,
          lastAttemptAt: now,
          ...(qa.isCorrect === true ? { lastCorrectAt: now } : {}),
        },
        $setOnInsert: {
          userId: claimed.userId,
          questionId: qa.questionId,
        },
      },
      { upsert: true }
    );

    for (const topicId of question.topicIds ?? []) {
      const topicExisting = await UserTopicStats.findOne({
        userId: claimed.userId,
        topicId,
      });
      const tTotal = (topicExisting?.totalAttempts ?? 0) + 1;
      const tCorrect = (topicExisting?.correctAttempts ?? 0) + correctInc;
      const tIncorrect = (topicExisting?.incorrectAttempts ?? 0) + incorrectInc;
      const tTime = (topicExisting?.totalTimeSeconds ?? 0) + time;

      await UserTopicStats.findOneAndUpdate(
        { userId: claimed.userId, topicId },
        {
          $set: {
            examId: question.examId,
            subjectId: question.subjectId,
            chapterId: question.chapterId,
            totalAttempts: tTotal,
            correctAttempts: tCorrect,
            incorrectAttempts: tIncorrect,
            accuracy: recalcAccuracy(tCorrect, tTotal),
            totalTimeSeconds: tTime,
            averageTimeSeconds: tTotal > 0 ? Math.round((tTime / tTotal) * 100) / 100 : 0,
            lastAttemptAt: now,
          },
          $setOnInsert: {
            userId: claimed.userId,
            topicId,
          },
        },
        { upsert: true }
      );
    }
  }
}

export async function getPerformance(userId: string) {
  const [questionStats, topicStats, historyCount] = await Promise.all([
    UserQuestionStats.find({ userId }).lean(),
    UserTopicStats.find({ userId }).lean(),
    TestAttempt.countDocuments({
      userId,
      status: { $in: [TestAttemptStatus.EVALUATED, TestAttemptStatus.SUBMITTED] },
    }),
  ]);

  const totalQuestionsAttempted = questionStats.length;
  const totalAttempts = questionStats.reduce((s, r) => s + r.totalAttempts, 0);
  const correctAttempts = questionStats.reduce((s, r) => s + r.correctAttempts, 0);
  const incorrectAttempts = questionStats.reduce((s, r) => s + r.incorrectAttempts, 0);
  const overallAccuracy = recalcAccuracy(correctAttempts, correctAttempts + incorrectAttempts);
  const avgTime =
    totalAttempts > 0
      ? Math.round(
          (questionStats.reduce((s, r) => s + r.totalTimeSeconds, 0) / totalAttempts) * 100
        ) / 100
      : 0;

  // Subject-wise
  const bySubject = new Map<
    string,
    { subjectId: string; attempts: number; correct: number; incorrect: number }
  >();
  for (const row of questionStats) {
    const sid = row.subjectId?.toString();
    if (!sid) continue;
    const cur = bySubject.get(sid) ?? {
      subjectId: sid,
      attempts: 0,
      correct: 0,
      incorrect: 0,
    };
    cur.attempts += row.totalAttempts;
    cur.correct += row.correctAttempts;
    cur.incorrect += row.incorrectAttempts;
    bySubject.set(sid, cur);
  }

  const subjectIds = [...bySubject.keys()];
  const subjects = await PyqSubject.find({ _id: { $in: subjectIds } })
    .select('name code')
    .lean();
  const subjectName = new Map(subjects.map((s) => [s._id.toString(), s.name]));

  const subjectPerformance = [...bySubject.values()].map((s) => ({
    subjectId: s.subjectId,
    name: subjectName.get(s.subjectId) ?? null,
    totalAttempts: s.attempts,
    correctAttempts: s.correct,
    incorrectAttempts: s.incorrect,
    accuracy: recalcAccuracy(s.correct, s.correct + s.incorrect),
  }));

  // Chapter-wise
  const byChapter = new Map<
    string,
    { chapterId: string; attempts: number; correct: number; incorrect: number }
  >();
  for (const row of questionStats) {
    const cid = row.chapterId?.toString();
    if (!cid) continue;
    const cur = byChapter.get(cid) ?? {
      chapterId: cid,
      attempts: 0,
      correct: 0,
      incorrect: 0,
    };
    cur.attempts += row.totalAttempts;
    cur.correct += row.correctAttempts;
    cur.incorrect += row.incorrectAttempts;
    byChapter.set(cid, cur);
  }
  const chapterIds = [...byChapter.keys()];
  const chapters = await PyqChapter.find({ _id: { $in: chapterIds } })
    .select('name')
    .lean();
  const chapterName = new Map(chapters.map((c) => [c._id.toString(), c.name]));
  const chapterPerformance = [...byChapter.values()].map((c) => ({
    chapterId: c.chapterId,
    name: chapterName.get(c.chapterId) ?? null,
    totalAttempts: c.attempts,
    correctAttempts: c.correct,
    incorrectAttempts: c.incorrect,
    accuracy: recalcAccuracy(c.correct, c.correct + c.incorrect),
  }));

  const incorrectQuestions = questionStats
    .filter((r) => r.incorrectAttempts > 0)
    .sort((a, b) => b.incorrectAttempts - a.incorrectAttempts)
    .slice(0, 50)
    .map((r) => ({
      questionId: r.questionId.toString(),
      incorrectAttempts: r.incorrectAttempts,
      correctAttempts: r.correctAttempts,
      accuracy: r.accuracy,
      lastAttemptAt: r.lastAttemptAt ?? null,
    }));

  return {
    summary: {
      sessionsCompleted: historyCount,
      uniqueQuestionsAttempted: totalQuestionsAttempted,
      totalAttempts,
      correctAttempts,
      incorrectAttempts,
      accuracy: overallAccuracy,
      averageTimeSeconds: avgTime,
      topicsTracked: topicStats.length,
    },
    subjectPerformance,
    chapterPerformance,
    incorrectQuestions,
  };
}

export async function getWeakTopics(userId: string, limit = 10) {
  const rows = await UserTopicStats.find({
    userId,
    totalAttempts: { $gte: 2 },
  })
    .sort({ accuracy: 1, totalAttempts: -1 })
    .limit(Math.min(50, Math.max(1, limit)))
    .lean();

  const topicIds = rows.map((r) => r.topicId);
  const topics = await PyqTopic.find({ _id: { $in: topicIds } })
    .select('name chapterId subjectId')
    .lean();
  const topicMap = new Map(topics.map((t) => [t._id.toString(), t]));

  return {
    // Rule-based: lowest accuracy with enough attempts
    items: rows.map((r) => {
      const topic = topicMap.get(r.topicId.toString());
      return {
        topicId: r.topicId.toString(),
        name: topic?.name ?? null,
        chapterId: r.chapterId?.toString() ?? topic?.chapterId?.toString() ?? null,
        subjectId: r.subjectId?.toString() ?? topic?.subjectId?.toString() ?? null,
        totalAttempts: r.totalAttempts,
        correctAttempts: r.correctAttempts,
        incorrectAttempts: r.incorrectAttempts,
        accuracy: r.accuracy,
        averageTimeSeconds: r.averageTimeSeconds,
        recommendation:
          r.accuracy < 50
            ? 'Revise this topic and retry chapter practice'
            : r.accuracy < 70
              ? 'Practice more questions from this topic'
              : 'Keep reinforcing with mixed practice',
      };
    }),
  };
}

export async function getHistory(
  userId: string,
  query: { page?: number; limit?: number }
) {
  const page = query.page ?? 1;
  const limit = query.limit ?? 20;
  const filter = {
    userId,
    status: { $in: [TestAttemptStatus.EVALUATED, TestAttemptStatus.SUBMITTED] },
  };
  const skip = (page - 1) * limit;
  const [items, total] = await Promise.all([
    TestAttempt.find(filter).sort({ submittedAt: -1, createdAt: -1 }).skip(skip).limit(limit).lean(),
    TestAttempt.countDocuments(filter),
  ]);

  return {
    items: items.map((a) => ({
      id: a._id.toString(),
      testType: a.testType,
      mode: a.mode,
      status: a.status,
      examId: a.examId?.toString() ?? null,
      subjectId: a.subjectId?.toString() ?? null,
      chapterId: a.chapterId?.toString() ?? null,
      paperId: a.paperId?.toString() ?? null,
      startedAt: a.startedAt,
      submittedAt: a.submittedAt ?? null,
      totalMarks: a.totalMarks,
      obtainedMarks: a.obtainedMarks,
      correctCount: a.correctCount,
      incorrectCount: a.incorrectCount,
      unansweredCount: a.unansweredCount,
      accuracy: a.accuracy,
      questionCount: a.questionReferences?.length ?? 0,
    })),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

export async function assertValidQuestionId(questionId: string) {
  if (!isValidObjectId(questionId)) throw ApiError.badRequest('Invalid question id');
  const exists = await Question.exists({ _id: questionId });
  if (!exists) throw ApiError.notFound('Question not found');
}
