import { Types } from 'mongoose';
import {
  QUIZ_HEARTBEAT_MAX_DELTA_MS,
  QUIZ_MAX_PROCESSED_EVENT_IDS,
  QUIZ_SESSION_MAX_DURATION_MS,
  QuizAnswerStatus,
  QuizAttemptStatus,
} from '../../../constants/quiz.constants';
import { ApiError } from '../../../utils/ApiError';
import { QuizAnswer } from '../models/quiz-answer.model';
import { QuizAttempt, type IQuizAttempt } from '../models/quiz-attempt.model';
import { QuizQuestion } from '../models/quiz-question.model';
import { computeRemainingMs } from '../utils/quiz-helpers';

function clampEndTime(now: Date, deadlineAt: Date): Date {
  return now.getTime() > deadlineAt.getTime() ? new Date(deadlineAt) : now;
}

/**
 * Closes any currently active question view session on the attempt using server timestamps.
 * Prevents overlapping sessions and caps session duration at the fixed deadline.
 */
export async function closeActiveQuestionSession(
  attempt: IQuizAttempt,
  now: Date = new Date()
): Promise<number> {
  if (!attempt.currentQuestionId || !attempt.currentQuestionOpenedAt) {
    return 0;
  }

  const effectiveEnd = clampEndTime(now, attempt.deadlineAt);
  const openedAt = new Date(attempt.currentQuestionOpenedAt);
  const rawDelta = Math.max(0, effectiveEnd.getTime() - openedAt.getTime());
  const boundedDelta = Math.min(rawDelta, QUIZ_SESSION_MAX_DURATION_MS);

  const answer = await QuizAnswer.findOne({
    attemptId: attempt._id,
    questionId: attempt.currentQuestionId,
  });

  if (answer) {
    const lastSession = answer.viewSessions[answer.viewSessions.length - 1];
    if (lastSession && !lastSession.closedAt) {
      lastSession.closedAt = effectiveEnd;
      lastSession.durationMs = boundedDelta;
    } else if (boundedDelta > 0) {
      answer.viewSessions.push({
        openedAt,
        closedAt: effectiveEnd,
        durationMs: boundedDelta,
      });
    }
    answer.totalTimeSpentMs = (answer.totalTimeSpentMs || 0) + boundedDelta;
    if (answer.answerStatus === QuizAnswerStatus.UNVISITED && !answer.selectedOptionId) {
      answer.answerStatus = QuizAnswerStatus.SKIPPED;
    }
    await answer.save();
  }

  attempt.currentQuestionId = null;
  attempt.currentQuestionOpenedAt = null;
  attempt.currentQuestionLastHeartbeatAt = null;
  attempt.lastActivityAt = effectiveEnd;
  await attempt.save();

  return boundedDelta;
}

async function claimEventId(attemptId: string, eventId?: string): Promise<boolean> {
  if (!eventId) return true;
  const updated = await QuizAttempt.findOneAndUpdate(
    {
      _id: attemptId,
      processedEventIds: { $ne: eventId },
    },
    {
      $push: {
        processedEventIds: {
          $each: [eventId],
          $slice: -QUIZ_MAX_PROCESSED_EVENT_IDS,
        },
      },
    },
    { new: false }
  );
  return Boolean(updated);
}

async function requireActiveOwnedAttempt(attemptId: string, studentId: string, now: Date) {
  const attempt = await QuizAttempt.findById(attemptId);
  if (!attempt) throw ApiError.notFound('Quiz attempt not found');
  if (String(attempt.studentId) !== studentId) {
    throw ApiError.forbidden('You do not have access to this attempt');
  }
  if (attempt.status !== QuizAttemptStatus.IN_PROGRESS) {
    throw ApiError.conflict('Quiz attempt is no longer active');
  }
  if (now.getTime() >= attempt.deadlineAt.getTime()) {
    throw ApiError.conflict('Quiz deadline has passed');
  }
  return attempt;
}

/**
 * Records that a student opened a question.
 * - Deduplicates via optional `eventId`.
 * - Closes any previously open question on the same attempt (no overlapping sessions).
 * - If the same question is already open, refreshes heartbeat without double-counting.
 */
export async function recordQuestionOpened(params: {
  attemptId: string;
  studentId: string;
  questionId: string;
  eventId?: string;
  now?: Date;
}) {
  const now = params.now ?? new Date();
  const attempt = await requireActiveOwnedAttempt(params.attemptId, params.studentId, now);

  const isFresh = await claimEventId(params.attemptId, params.eventId);
  if (!isFresh) {
    return {
      deduplicated: true,
      questionId: params.questionId,
      remainingMs: computeRemainingMs(attempt.deadlineAt, now),
      deadlineAt: attempt.deadlineAt.toISOString(),
      serverTime: now.toISOString(),
    };
  }

  const question = await QuizQuestion.findOne({
    _id: params.questionId,
    quizSetId: attempt.quizSetId,
    isActive: true,
  })
    .select('_id')
    .lean();
  if (!question) {
    throw ApiError.badRequest('Question does not belong to this quiz set');
  }

  // If the same question is already open, treat as idempotent (prevent overlapping double-count).
  if (
    attempt.currentQuestionId &&
    String(attempt.currentQuestionId) === params.questionId &&
    attempt.currentQuestionOpenedAt
  ) {
    attempt.currentQuestionLastHeartbeatAt = now;
    attempt.lastActivityAt = now;
    await attempt.save();
    return {
      deduplicated: false,
      alreadyOpen: true,
      questionId: params.questionId,
      remainingMs: computeRemainingMs(attempt.deadlineAt, now),
      deadlineAt: attempt.deadlineAt.toISOString(),
      serverTime: now.toISOString(),
    };
  }

  // Close any other currently open question first.
  if (attempt.currentQuestionId) {
    await closeActiveQuestionSession(attempt, now);
  }

  // Ensure answer doc exists and push open session.
  const qObjId = new Types.ObjectId(params.questionId);
  let answer = await QuizAnswer.findOne({
    attemptId: attempt._id,
    questionId: qObjId,
  });
  if (!answer) {
    answer = await QuizAnswer.create({
      attemptId: attempt._id,
      quizSetId: attempt.quizSetId,
      questionId: qObjId,
      studentId: attempt.studentId,
      answerStatus: QuizAnswerStatus.SKIPPED,
      firstOpenedAt: now,
      lastOpenedAt: now,
      totalTimeSpentMs: 0,
      viewSessions: [{ openedAt: now, closedAt: null, durationMs: 0 }],
    });
  } else {
    if (!answer.firstOpenedAt) answer.firstOpenedAt = now;
    answer.lastOpenedAt = now;
    if (answer.answerStatus === QuizAnswerStatus.UNVISITED) {
      answer.answerStatus = QuizAnswerStatus.SKIPPED;
    }
    answer.viewSessions.push({ openedAt: now, closedAt: null, durationMs: 0 });
    await answer.save();
  }

  attempt.currentQuestionId = qObjId;
  attempt.currentQuestionOpenedAt = now;
  attempt.currentQuestionLastHeartbeatAt = now;
  attempt.lastActivityAt = now;
  await attempt.save();

  return {
    deduplicated: false,
    alreadyOpen: false,
    questionId: params.questionId,
    totalTimeSpentMs: answer.totalTimeSpentMs,
    remainingMs: computeRemainingMs(attempt.deadlineAt, now),
    deadlineAt: attempt.deadlineAt.toISOString(),
    serverTime: now.toISOString(),
  };
}

export async function recordQuestionClosed(params: {
  attemptId: string;
  studentId: string;
  questionId: string;
  eventId?: string;
  now?: Date;
}) {
  const now = params.now ?? new Date();
  const attempt = await requireActiveOwnedAttempt(params.attemptId, params.studentId, now);

  const isFresh = await claimEventId(params.attemptId, params.eventId);
  if (!isFresh) {
    return {
      deduplicated: true,
      questionId: params.questionId,
      durationAddedMs: 0,
      remainingMs: computeRemainingMs(attempt.deadlineAt, now),
      deadlineAt: attempt.deadlineAt.toISOString(),
      serverTime: now.toISOString(),
    };
  }

  let durationAddedMs = 0;
  if (attempt.currentQuestionId && String(attempt.currentQuestionId) === params.questionId) {
    durationAddedMs = await closeActiveQuestionSession(attempt, now);
  }

  return {
    deduplicated: false,
    questionId: params.questionId,
    durationAddedMs,
    remainingMs: computeRemainingMs(attempt.deadlineAt, now),
    deadlineAt: attempt.deadlineAt.toISOString(),
    serverTime: now.toISOString(),
  };
}

export async function recordQuizHeartbeat(params: {
  attemptId: string;
  studentId: string;
  questionId?: string;
  now?: Date;
}) {
  const now = params.now ?? new Date();
  const attempt = await QuizAttempt.findById(params.attemptId);
  if (!attempt) throw ApiError.notFound('Quiz attempt not found');
  if (String(attempt.studentId) !== params.studentId) {
    throw ApiError.forbidden('You do not have access to this attempt');
  }

  const remainingMs = computeRemainingMs(attempt.deadlineAt, now);
  if (attempt.status !== QuizAttemptStatus.IN_PROGRESS || remainingMs <= 0) {
    return {
      expired: true,
      status: attempt.status,
      remainingMs: 0,
      deadlineAt: attempt.deadlineAt.toISOString(),
      serverTime: now.toISOString(),
    };
  }

  // If the previous heartbeat was stale (> max delta), close the old session at the bounded cap
  // and open a fresh session so backgrounded/disconnected intervals don't inflate question time.
  if (
    attempt.currentQuestionId &&
    attempt.currentQuestionLastHeartbeatAt &&
    now.getTime() - attempt.currentQuestionLastHeartbeatAt.getTime() >
      QUIZ_HEARTBEAT_MAX_DELTA_MS * 2
  ) {
    const cappedClose = new Date(
      attempt.currentQuestionLastHeartbeatAt.getTime() + QUIZ_HEARTBEAT_MAX_DELTA_MS
    );
    const sameQuestionId = String(attempt.currentQuestionId);
    await closeActiveQuestionSession(attempt, cappedClose);
    await recordQuestionOpened({
      attemptId: params.attemptId,
      studentId: params.studentId,
      questionId: params.questionId || sameQuestionId,
      now,
    });
  } else {
    attempt.currentQuestionLastHeartbeatAt = now;
    attempt.lastActivityAt = now;
    await attempt.save();
  }

  return {
    expired: false,
    status: attempt.status,
    remainingMs,
    deadlineAt: attempt.deadlineAt.toISOString(),
    serverTime: now.toISOString(),
  };
}
