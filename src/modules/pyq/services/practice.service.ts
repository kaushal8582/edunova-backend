import { randomUUID } from 'node:crypto';
import {
  PracticeMode,
  PracticeTestType,
  QuestionAttemptStatus,
  QuestionPaperStatus,
  QuestionStatus,
  TestAttemptStatus,
  type PracticeMode as PracticeModeValue,
  type PracticeTestType as PracticeTestTypeValue,
} from '../../../constants/pyq.constants';
import { ApiError } from '../../../utils/ApiError';
import { isValidObjectId } from '../../../utils/mongo';
import { Question } from '../models/question.model';
import { QuestionAttempt } from '../models/question-attempt.model';
import { QuestionPaper } from '../models/question-paper.model';
import { QuestionSection } from '../models/question-section.model';
import { QuestionSolution } from '../models/question-solution.model';
import {
  TestAttempt,
  type ITestQuestionReference,
} from '../models/test-attempt.model';
import { serializeQuestionViewer } from '../utils/serializers';
import { parseAnswerConfiguration } from '../validators/answer-schemas';
import type {
  CreatePracticeSessionInput,
  SaveAnswerInput,
} from '../validators/practice.validators';
import { applyAttemptStats } from './analytics.service';
import { gradeAnswer } from './grading.engine';

type UserCtx = { userId: string };

function shuffle<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j]!, arr[i]!];
  }
  return arr;
}

async function expireIfNeeded(attempt: InstanceType<typeof TestAttempt>) {
  if (
    attempt.status === TestAttemptStatus.IN_PROGRESS &&
    attempt.expiresAt &&
    attempt.expiresAt.getTime() <= Date.now()
  ) {
    attempt.status = TestAttemptStatus.EXPIRED;
    await attempt.save();
  }
}

async function requireOwnedAttempt(sessionId: string, userId: string) {
  if (!isValidObjectId(sessionId)) throw ApiError.badRequest('Invalid session id');
  const attempt = await TestAttempt.findById(sessionId);
  if (!attempt) throw ApiError.notFound('Practice session not found');
  if (attempt.userId.toString() !== userId) {
    throw ApiError.forbidden('You cannot access this practice session');
  }
  await expireIfNeeded(attempt);
  return attempt;
}

async function buildQuestionPool(input: CreatePracticeSessionInput) {
  if (input.testType === PracticeTestType.FULL_PAPER) {
    if (!input.paperId || !isValidObjectId(input.paperId)) {
      throw ApiError.badRequest('Valid paperId is required');
    }
    const paper = await QuestionPaper.findOne({
      _id: input.paperId,
      status: QuestionPaperStatus.PUBLISHED,
    }).lean();
    if (!paper) throw ApiError.notFound('Published paper not found');

    const sections = await QuestionSection.find({ paperId: paper._id })
      .sort({ displayOrder: 1 })
      .lean();
    if (!sections.length) throw ApiError.badRequest('Paper has no sections');

    const orderedIds = sections.flatMap((s) => s.questionIds ?? []);
    const published = await Question.find({
      _id: { $in: orderedIds },
      status: QuestionStatus.PUBLISHED,
    })
      .select('currentVersion marks negativeMarks')
      .lean();
    const qMap = new Map(published.map((q) => [q._id.toString(), q]));

    const refs: ITestQuestionReference[] = [];
    let order = 0;
    for (const section of sections) {
      for (const qid of section.questionIds ?? []) {
        const question = qMap.get(qid.toString());
        if (!question) continue;
        refs.push({
          questionId: question._id,
          questionVersion: question.currentVersion ?? 1,
          displayOrder: order,
          marks: section.marksPerQuestion ?? question.marks,
          negativeMarks: section.negativeMarks ?? question.negativeMarks,
          sectionId: section._id,
        });
        order += 1;
      }
    }
    if (!refs.length) throw ApiError.badRequest('Paper has no published questions');
    return {
      refs,
      examId: paper.examId,
      subjectId: paper.subjectId,
      paperId: paper._id,
      durationSeconds: input.durationSeconds ?? (paper.durationMinutes
        ? paper.durationMinutes * 60
        : undefined),
    };
  }

  const filter: Record<string, unknown> = { status: QuestionStatus.PUBLISHED };
  if (input.examId) {
    if (!isValidObjectId(input.examId)) throw ApiError.badRequest('Invalid examId');
    filter.examId = input.examId;
  }
  if (input.subjectId) {
    if (!isValidObjectId(input.subjectId)) throw ApiError.badRequest('Invalid subjectId');
    filter.subjectId = input.subjectId;
  }

  const chapterIds = [
    ...(input.chapterId ? [input.chapterId] : []),
    ...(input.chapterIds ?? []),
  ];
  if (chapterIds.length) {
    for (const id of chapterIds) {
      if (!isValidObjectId(id)) throw ApiError.badRequest('Invalid chapterId');
    }
    filter.chapterId = chapterIds.length === 1 ? chapterIds[0] : { $in: chapterIds };
  }
  if (input.topicIds?.length) {
    for (const id of input.topicIds) {
      if (!isValidObjectId(id)) throw ApiError.badRequest('Invalid topicId');
    }
    filter.topicIds = { $in: input.topicIds };
  }
  if (input.difficulty) filter.difficulty = input.difficulty;
  if (input.yearFrom || input.yearTo) {
    const yearFilter: Record<string, number> = {};
    if (input.yearFrom) yearFilter.$gte = input.yearFrom;
    if (input.yearTo) yearFilter.$lte = input.yearTo;
    filter['source.official.year'] = yearFilter;
  }

  if (input.testType === PracticeTestType.CHAPTER_PRACTICE && !chapterIds.length) {
    throw ApiError.badRequest('chapterId is required for chapter practice');
  }

  const candidates = await Question.find(filter)
    .select('currentVersion marks negativeMarks examId subjectId')
    .limit(500)
    .lean();
  if (!candidates.length) {
    throw ApiError.badRequest('No published questions match the selected filters');
  }

  const picked = shuffle(candidates).slice(0, input.questionCount);
  const refs: ITestQuestionReference[] = picked.map((q, index) => ({
    questionId: q._id,
    questionVersion: q.currentVersion ?? 1,
    displayOrder: index,
    marks: q.marks,
    negativeMarks: q.negativeMarks,
  }));

  return {
    refs,
    examId: input.examId ? (input.examId as never) : picked[0]?.examId,
    subjectId: input.subjectId ? (input.subjectId as never) : picked[0]?.subjectId,
    paperId: undefined,
    durationSeconds: input.durationSeconds,
  };
}

export async function createSession(params: UserCtx & { input: CreatePracticeSessionInput }) {
  const input = params.input;
  const pool = await buildQuestionPool(input);
  const totalMarks = pool.refs.reduce((sum, r) => sum + r.marks, 0);
  const startedAt = new Date();
  const expiresAt =
    pool.durationSeconds != null
      ? new Date(startedAt.getTime() + pool.durationSeconds * 1000)
      : undefined;

  const attempt = await TestAttempt.create({
    userId: params.userId,
    testType: input.testType as PracticeTestTypeValue,
    mode: (input.mode ?? PracticeMode.EXAM) as PracticeModeValue,
    examId: pool.examId,
    subjectId: pool.subjectId,
    chapterId: input.chapterId,
    topicIds: input.topicIds ?? [],
    paperId: pool.paperId,
    questionReferences: pool.refs,
    status: TestAttemptStatus.IN_PROGRESS,
    startedAt,
    expiresAt,
    durationSeconds: pool.durationSeconds,
    totalMarks,
    obtainedMarks: 0,
    correctCount: 0,
    incorrectCount: 0,
    unansweredCount: pool.refs.length,
    accuracy: 0,
  });

  await QuestionAttempt.insertMany(
    pool.refs.map((ref) => ({
      testAttemptId: attempt._id,
      userId: params.userId,
      questionId: ref.questionId,
      questionVersion: ref.questionVersion,
      status: QuestionAttemptStatus.NOT_VISITED,
      marksAwarded: 0,
      timeSpentSeconds: 0,
      hintsUsed: 0,
      isCorrect: null,
    }))
  );

  return getSession(params.userId, attempt._id.toString());
}

export async function getSession(userId: string, sessionId: string) {
  const attempt = await requireOwnedAttempt(sessionId, userId);
  const qAttempts = await QuestionAttempt.find({ testAttemptId: attempt._id }).lean();
  const byQuestion = new Map(qAttempts.map((a) => [a.questionId.toString(), a]));

  const questionIds = attempt.questionReferences.map((r) => r.questionId);
  const questions = await Question.find({ _id: { $in: questionIds } }).lean();
  const qMap = new Map(questions.map((q) => [q._id.toString(), q]));

  const reveal =
    attempt.mode === PracticeMode.LEARNING ||
    attempt.status === TestAttemptStatus.SUBMITTED ||
    attempt.status === TestAttemptStatus.EVALUATED;

  const items = [...attempt.questionReferences]
    .sort((a, b) => a.displayOrder - b.displayOrder)
    .map((ref) => {
      const q = qMap.get(ref.questionId.toString());
      const qa = byQuestion.get(ref.questionId.toString());
      const base = {
        questionId: ref.questionId.toString(),
        questionVersion: ref.questionVersion,
        displayOrder: ref.displayOrder,
        marks: ref.marks,
        negativeMarks: ref.negativeMarks,
        sectionId: ref.sectionId?.toString() ?? null,
        status: qa?.status ?? QuestionAttemptStatus.NOT_VISITED,
        answer: qa?.answer ?? null,
        timeSpentSeconds: qa?.timeSpentSeconds ?? 0,
        question: q ? serializeQuestionViewer(q) : null,
      };
      if (reveal && attempt.mode === PracticeMode.LEARNING && qa?.answer) {
        return {
          ...base,
          isCorrect: qa.isCorrect,
          marksAwarded: qa.marksAwarded,
        };
      }
      return base;
    });

  return {
    id: attempt._id.toString(),
    testType: attempt.testType,
    mode: attempt.mode,
    status: attempt.status,
    examId: attempt.examId?.toString() ?? null,
    subjectId: attempt.subjectId?.toString() ?? null,
    chapterId: attempt.chapterId?.toString() ?? null,
    topicIds: (attempt.topicIds ?? []).map((id) => id.toString()),
    paperId: attempt.paperId?.toString() ?? null,
    startedAt: attempt.startedAt,
    submittedAt: attempt.submittedAt ?? null,
    expiresAt: attempt.expiresAt ?? null,
    durationSeconds: attempt.durationSeconds ?? null,
    totalMarks: attempt.totalMarks,
    questionCount: attempt.questionReferences.length,
    questions: items,
  };
}

export async function saveAnswer(
  params: UserCtx & { sessionId: string; questionId: string; input: SaveAnswerInput }
) {
  const attempt = await requireOwnedAttempt(params.sessionId, params.userId);
  if (attempt.status !== TestAttemptStatus.IN_PROGRESS) {
    throw ApiError.badRequest('Session is no longer accepting answers');
  }
  if (attempt.expiresAt && attempt.expiresAt.getTime() <= Date.now()) {
    attempt.status = TestAttemptStatus.EXPIRED;
    await attempt.save();
    throw ApiError.badRequest('Session has expired');
  }

  const ref = attempt.questionReferences.find(
    (r) => r.questionId.toString() === params.questionId
  );
  if (!ref) throw ApiError.badRequest('Question is not part of this session');

  const question = await Question.findById(params.questionId)
    .select('+answerConfiguration')
    .lean();
  if (!question) throw ApiError.notFound('Question not found');

  let qa = await QuestionAttempt.findOne({
    testAttemptId: attempt._id,
    questionId: params.questionId,
  });
  if (!qa) {
    qa = await QuestionAttempt.create({
      testAttemptId: attempt._id,
      userId: params.userId,
      questionId: params.questionId,
      questionVersion: ref.questionVersion,
      status: QuestionAttemptStatus.NOT_VISITED,
    });
  }

  if (params.input.clearAnswer) {
    qa.answer = undefined;
    qa.isCorrect = null;
    qa.marksAwarded = 0;
    qa.answeredAt = undefined;
    qa.status = params.input.markForReview
      ? QuestionAttemptStatus.MARKED_FOR_REVIEW
      : QuestionAttemptStatus.UNANSWERED;
  } else if (params.input.answer !== undefined) {
    qa.answer = (params.input.answer ?? undefined) as never;
    qa.answeredAt = new Date();
    const hasAnswer = params.input.answer != null;
    if (params.input.markForReview) {
      qa.status = hasAnswer
        ? QuestionAttemptStatus.ANSWERED_AND_MARKED
        : QuestionAttemptStatus.MARKED_FOR_REVIEW;
    } else {
      qa.status = hasAnswer
        ? QuestionAttemptStatus.ANSWERED
        : QuestionAttemptStatus.UNANSWERED;
    }

    if (attempt.mode === PracticeMode.LEARNING && hasAnswer) {
      let answerConfig = question.answerConfiguration;
      try {
        if (answerConfig) {
          answerConfig = parseAnswerConfiguration(question.questionType, answerConfig);
        }
      } catch {
        answerConfig = question.answerConfiguration;
      }
      const graded = gradeAnswer({
        questionType: question.questionType,
        answerConfiguration: answerConfig as never,
        studentAnswer: params.input.answer as never,
        marks: ref.marks,
        negativeMarks: ref.negativeMarks,
      });
      qa.isCorrect = graded.isCorrect;
      qa.marksAwarded = graded.marksAwarded;
    } else {
      // Exam mode: store only; grade on submit
      qa.isCorrect = null;
      qa.marksAwarded = 0;
    }
  } else if (params.input.markForReview != null) {
    const hasAnswer = qa.answer != null;
    qa.status = params.input.markForReview
      ? hasAnswer
        ? QuestionAttemptStatus.ANSWERED_AND_MARKED
        : QuestionAttemptStatus.MARKED_FOR_REVIEW
      : hasAnswer
        ? QuestionAttemptStatus.ANSWERED
        : QuestionAttemptStatus.UNANSWERED;
  }

  if (params.input.timeSpentSeconds != null) {
    qa.timeSpentSeconds = Math.max(qa.timeSpentSeconds, params.input.timeSpentSeconds);
  }

  await qa.save();

  const response: Record<string, unknown> = {
    questionId: params.questionId,
    status: qa.status,
    answer: qa.answer ?? null,
    timeSpentSeconds: qa.timeSpentSeconds,
  };

  if (attempt.mode === PracticeMode.LEARNING) {
    response.isCorrect = qa.isCorrect;
    response.marksAwarded = qa.marksAwarded;
  }

  return response;
}

export async function submitSession(params: UserCtx & { sessionId: string }) {
  const attempt = await requireOwnedAttempt(params.sessionId, params.userId);
  if (
    attempt.status === TestAttemptStatus.SUBMITTED ||
    attempt.status === TestAttemptStatus.EVALUATED
  ) {
    throw ApiError.conflict('Session already submitted');
  }
  if (
    attempt.status !== TestAttemptStatus.IN_PROGRESS &&
    attempt.status !== TestAttemptStatus.EXPIRED
  ) {
    throw ApiError.badRequest(`Cannot submit session in status ${attempt.status}`);
  }

  // Optimistic lock via submissionToken
  const token = randomUUID();
  const locked = await TestAttempt.findOneAndUpdate(
    {
      _id: attempt._id,
      status: { $in: [TestAttemptStatus.IN_PROGRESS, TestAttemptStatus.EXPIRED] },
      $or: [{ submissionToken: { $exists: false } }, { submissionToken: null }],
    },
    { $set: { submissionToken: token, status: TestAttemptStatus.SUBMITTED } },
    { returnDocument: 'after' }
  );
  if (!locked) {
    throw ApiError.conflict('Session already submitted');
  }

  const qAttempts = await QuestionAttempt.find({ testAttemptId: attempt._id });
  const byQ = new Map(qAttempts.map((a) => [a.questionId.toString(), a]));
  const questionIds = attempt.questionReferences.map((r) => r.questionId);
  const questions = await Question.find({ _id: { $in: questionIds } })
    .select('+answerConfiguration')
    .lean();
  const questionMap = new Map(questions.map((q) => [q._id.toString(), q]));

  let correctCount = 0;
  let incorrectCount = 0;
  let unansweredCount = 0;
  let obtainedMarks = 0;
  const bulkOps: Array<{
    updateOne: {
      filter: { _id: (typeof qAttempts)[number]['_id'] };
      update: { $set: Record<string, unknown> };
    };
  }> = [];

  for (const ref of attempt.questionReferences) {
    const qa = byQ.get(ref.questionId.toString());
    const question = questionMap.get(ref.questionId.toString());
    if (!question) {
      unansweredCount += 1;
      continue;
    }

    let answerConfig = question.answerConfiguration;
    try {
      if (answerConfig) {
        answerConfig = parseAnswerConfiguration(question.questionType, answerConfig);
      }
    } catch {
      /* keep raw */
    }

    const graded = gradeAnswer({
      questionType: question.questionType,
      answerConfiguration: answerConfig as never,
      studentAnswer: (qa?.answer as never) ?? null,
      marks: ref.marks,
      negativeMarks: ref.negativeMarks,
    });

    if (!qa) {
      unansweredCount += 1;
      continue;
    }

    if (graded.isCorrect === true) correctCount += 1;
    else if (graded.isCorrect === false) incorrectCount += 1;
    else if (qa.answer == null) unansweredCount += 1;
    obtainedMarks += graded.marksAwarded;

    bulkOps.push({
      updateOne: {
        filter: { _id: qa._id },
        update: {
          $set: {
            isCorrect: graded.isCorrect,
            marksAwarded: graded.marksAwarded,
          },
        },
      },
    });
  }

  if (bulkOps.length) {
    await QuestionAttempt.bulkWrite(bulkOps, { ordered: false });
  }

  const attempted = correctCount + incorrectCount;
  locked.correctCount = correctCount;
  locked.incorrectCount = incorrectCount;
  locked.unansweredCount = unansweredCount;
  locked.obtainedMarks = obtainedMarks;
  locked.accuracy = attempted > 0 ? Math.round((correctCount / attempted) * 10000) / 100 : 0;
  locked.submittedAt = new Date();
  locked.status = TestAttemptStatus.EVALUATED;
  await locked.save();

  // Idempotent analytics update (safe on retries)
  await applyAttemptStats(locked._id.toString());

  return getResult(params.userId, locked._id.toString());
}

export async function getResult(userId: string, sessionId: string) {
  const attempt = await requireOwnedAttempt(sessionId, userId);
  if (
    attempt.status !== TestAttemptStatus.SUBMITTED &&
    attempt.status !== TestAttemptStatus.EVALUATED
  ) {
    throw ApiError.badRequest('Results are available only after submission');
  }

  const qAttempts = await QuestionAttempt.find({ testAttemptId: attempt._id }).lean();
  const byQ = new Map(qAttempts.map((a) => [a.questionId.toString(), a]));
  const questionIds = attempt.questionReferences.map((r) => r.questionId);
  const questions = await Question.find({ _id: { $in: questionIds } })
    .select('+answerConfiguration')
    .lean();
  const qMap = new Map(questions.map((q) => [q._id.toString(), q]));

  const solutions = await QuestionSolution.find({
    questionId: { $in: questionIds },
  })
    .select('+correctAnswer')
    .lean();
  const solMap = new Map(
    solutions.map((s) => [`${s.questionId.toString()}:${s.questionVersion}`, s])
  );

  const items = [...attempt.questionReferences]
    .sort((a, b) => a.displayOrder - b.displayOrder)
    .map((ref) => {
      const q = qMap.get(ref.questionId.toString());
      const qa = byQ.get(ref.questionId.toString());
      const sol = solMap.get(`${ref.questionId.toString()}:${ref.questionVersion}`);
      return {
        questionId: ref.questionId.toString(),
        questionVersion: ref.questionVersion,
        displayOrder: ref.displayOrder,
        marks: ref.marks,
        negativeMarks: ref.negativeMarks,
        studentAnswer: qa?.answer ?? null,
        isCorrect: qa?.isCorrect ?? null,
        marksAwarded: qa?.marksAwarded ?? 0,
        timeSpentSeconds: qa?.timeSpentSeconds ?? 0,
        status: qa?.status ?? QuestionAttemptStatus.UNANSWERED,
        question: q ? serializeQuestionViewer(q) : null,
        correctAnswer: q?.answerConfiguration ?? sol?.correctAnswer ?? null,
        solution: sol
          ? {
              summary: sol.summary ?? null,
              explanation: sol.explanation ?? null,
              steps: sol.steps ?? [],
              alternativeMethods: sol.alternativeMethods ?? [],
              hints: sol.hints ?? [],
              verificationStatus: sol.verificationStatus,
            }
          : null,
      };
    });

  return {
    id: attempt._id.toString(),
    testType: attempt.testType,
    mode: attempt.mode,
    status: attempt.status,
    startedAt: attempt.startedAt,
    submittedAt: attempt.submittedAt ?? null,
    totalMarks: attempt.totalMarks,
    obtainedMarks: attempt.obtainedMarks,
    correctCount: attempt.correctCount,
    incorrectCount: attempt.incorrectCount,
    unansweredCount: attempt.unansweredCount,
    accuracy: attempt.accuracy,
    questions: items,
  };
}

/** Stage 5 stub */
export async function generateSimilarForPractice(_userId: string, _questionId: string) {
  throw ApiError.badRequest('Similar question generation is not available yet (Stage 5)');
}
