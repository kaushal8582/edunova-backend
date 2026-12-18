import type { Server as SocketIOServer } from 'socket.io';
import {
  QuizAnswerStatus,
  QuizAttemptStatus,
} from '../../../constants/quiz.constants';
import {
  emitToQuizAttempt,
  quizAttemptRoom,
  quizSetRoom,
  type AuthenticatedSocket,
} from '../../../infrastructure/realtime/socket';
import { isValidObjectId } from '../../../utils/mongo';
import { QuizAnswer } from '../models/quiz-answer.model';
import { QuizAttempt } from '../models/quiz-attempt.model';
import { QuizQuestion } from '../models/quiz-question.model';
import { finalizeQuizAttempt } from '../services/quiz-scoring.service';
import {
  recordQuestionClosed,
  recordQuestionOpened,
  recordQuizHeartbeat,
} from '../services/quiz-time-tracking.service';
import { computeRemainingMs } from '../utils/quiz-helpers';

type AckFn = (response: Record<string, unknown>) => void;

const RATE_WINDOW_MS = 10_000;
const RATE_MAX_EVENTS = 80;
const DEADLINE_WARNING_MS = 60_000;

function createSocketRateLimiter() {
  let windowStart = Date.now();
  let count = 0;
  return () => {
    const now = Date.now();
    if (now - windowStart > RATE_WINDOW_MS) {
      windowStart = now;
      count = 0;
    }
    count += 1;
    return count <= RATE_MAX_EVENTS;
  };
}

function replyError(
  socket: AuthenticatedSocket,
  ack: AckFn | undefined,
  code: string,
  message: string
) {
  const payload = { ok: false, code, message };
  socket.emit('quiz:error', { code, message });
  if (typeof ack === 'function') ack(payload);
}

export function registerQuizSocketHandlers(
  _io: SocketIOServer,
  socket: AuthenticatedSocket
): void {
  const userId = socket.data.user.id;
  const allowEvent = createSocketRateLimiter();
  socket.data.joinedAttempts = new Set<string>();

  const guardRate = (ack?: AckFn): boolean => {
    if (process.env.NODE_ENV !== 'test' && !allowEvent()) {
      replyError(socket, ack, 'RATE_LIMITED', 'Too many quiz events. Slow down.');
      return false;
    }
    return true;
  };

  /**
   * CLIENT -> SERVER: quiz:join
   * Verifies ownership, joins attempt & set rooms, restores saved answers/review flags,
   * and returns server-authoritative remaining time & fixed deadline.
   */
  socket.on(
    'quiz:join',
    async (payload: { attemptId?: string } = {}, ack?: AckFn) => {
      if (!guardRate(ack)) return;
      try {
        const attemptId = String(payload?.attemptId || '');
        if (!isValidObjectId(attemptId)) {
          return replyError(socket, ack, 'INVALID_ATTEMPT', 'Valid attemptId is required');
        }

        const attempt = await QuizAttempt.findById(attemptId).lean();
        if (!attempt) {
          return replyError(socket, ack, 'NOT_FOUND', 'Quiz attempt not found');
        }
        if (String(attempt.studentId) !== userId) {
          return replyError(socket, ack, 'FORBIDDEN', 'You do not own this quiz attempt');
        }

        const now = new Date();
        const quizSetId = String(attempt.quizSetId);
        await socket.join(quizAttemptRoom(attemptId));
        await socket.join(quizSetRoom(quizSetId));
        socket.data.joinedAttempts?.add(attemptId);

        // If attempt is still IN_PROGRESS but fixed deadline already passed, auto-submit immediately.
        if (
          attempt.status === QuizAttemptStatus.IN_PROGRESS &&
          now.getTime() >= new Date(attempt.deadlineAt).getTime()
        ) {
          const outcome = await finalizeQuizAttempt({
            attemptId,
            finalStatus: QuizAttemptStatus.AUTO_SUBMITTED,
            now,
          });
          const autoPayload = {
            attemptId,
            quizSetId,
            status: outcome.attempt.status,
            submittedAt: outcome.attempt.submittedAt?.toISOString() ?? now.toISOString(),
            reason: 'DEADLINE_REACHED',
          };
          socket.emit('quiz:auto-submit', autoPayload);
          socket.emit('quiz:result-ready', {
            attemptId,
            quizSetId,
            submittedAt: outcome.result.submittedAt.toISOString(),
          });
          if (typeof ack === 'function') ack({ ok: true, ...autoPayload });
          return;
        }

        const savedAnswers = await QuizAnswer.find({ attemptId: attempt._id })
          .select('questionId selectedOptionId answerStatus isMarkedForReview totalTimeSpentMs')
          .lean();

        const remainingMs = computeRemainingMs(attempt.deadlineAt, now);
        const joinedPayload = {
          attemptId,
          quizSetId,
          status: attempt.status,
          selectedLanguage: attempt.selectedLanguage,
          startedAt: new Date(attempt.startedAt).toISOString(),
          deadlineAt: new Date(attempt.deadlineAt).toISOString(),
          remainingMs,
          serverTime: now.toISOString(),
          answers: savedAnswers.map((a) => ({
            questionId: String(a.questionId),
            selectedOptionId: a.selectedOptionId ?? null,
            answerStatus: a.answerStatus,
            isMarkedForReview: Boolean(a.isMarkedForReview),
            totalTimeSpentMs: a.totalTimeSpentMs || 0,
          })),
        };

        socket.emit('quiz:joined', joinedPayload);
        socket.emit('quiz:timer-sync', {
          attemptId,
          deadlineAt: joinedPayload.deadlineAt,
          remainingMs,
          serverTime: joinedPayload.serverTime,
        });
        if (typeof ack === 'function') ack({ ok: true, data: joinedPayload });
      } catch (err) {
        replyError(
          socket,
          ack,
          'JOIN_FAILED',
          err instanceof Error ? err.message : 'Failed to join attempt'
        );
      }
    }
  );

  /**
   * CLIENT -> SERVER: question:opened
   */
  socket.on(
    'question:opened',
    async (
      payload: { attemptId?: string; questionId?: string; eventId?: string } = {},
      ack?: AckFn
    ) => {
      if (!guardRate(ack)) return;
      try {
        const attemptId = String(payload?.attemptId || '');
        const questionId = String(payload?.questionId || '');
        if (!isValidObjectId(attemptId) || !isValidObjectId(questionId)) {
          return replyError(socket, ack, 'INVALID_PAYLOAD', 'Valid attemptId and questionId required');
        }
        const res = await recordQuestionOpened({
          attemptId,
          studentId: userId,
          questionId,
          eventId: payload?.eventId ? String(payload.eventId) : undefined,
        });
        if (typeof ack === 'function') ack({ ok: true, data: res });
      } catch (err) {
        replyError(
          socket,
          ack,
          'QUESTION_OPEN_FAILED',
          err instanceof Error ? err.message : 'Failed to track question open'
        );
      }
    }
  );

  /**
   * CLIENT -> SERVER: question:closed
   */
  socket.on(
    'question:closed',
    async (
      payload: { attemptId?: string; questionId?: string; eventId?: string } = {},
      ack?: AckFn
    ) => {
      if (!guardRate(ack)) return;
      try {
        const attemptId = String(payload?.attemptId || '');
        const questionId = String(payload?.questionId || '');
        if (!isValidObjectId(attemptId) || !isValidObjectId(questionId)) {
          return replyError(socket, ack, 'INVALID_PAYLOAD', 'Valid attemptId and questionId required');
        }
        const res = await recordQuestionClosed({
          attemptId,
          studentId: userId,
          questionId,
          eventId: payload?.eventId ? String(payload.eventId) : undefined,
        });
        if (typeof ack === 'function') ack({ ok: true, data: res });
      } catch (err) {
        replyError(
          socket,
          ack,
          'QUESTION_CLOSE_FAILED',
          err instanceof Error ? err.message : 'Failed to track question close'
        );
      }
    }
  );

  /**
   * CLIENT -> SERVER: answer:updated
   */
  socket.on(
    'answer:updated',
    async (
      payload: {
        attemptId?: string;
        questionId?: string;
        selectedOptionId?: string | null;
        isMarkedForReview?: boolean;
      } = {},
      ack?: AckFn
    ) => {
      if (!guardRate(ack)) return;
      try {
        const attemptId = String(payload?.attemptId || '');
        const questionId = String(payload?.questionId || '');
        if (!isValidObjectId(attemptId) || !isValidObjectId(questionId)) {
          return replyError(socket, ack, 'INVALID_PAYLOAD', 'Valid attemptId and questionId required');
        }

        const now = new Date();
        const attempt = await QuizAttempt.findById(attemptId);
        if (!attempt) return replyError(socket, ack, 'NOT_FOUND', 'Quiz attempt not found');
        if (String(attempt.studentId) !== userId) {
          return replyError(socket, ack, 'FORBIDDEN', 'You do not own this quiz attempt');
        }
        if (attempt.status !== QuizAttemptStatus.IN_PROGRESS) {
          return replyError(socket, ack, 'ATTEMPT_CLOSED', 'Attempt is already submitted');
        }
        if (now.getTime() >= attempt.deadlineAt.getTime()) {
          const outcome = await finalizeQuizAttempt({
            attemptId,
            finalStatus: QuizAttemptStatus.AUTO_SUBMITTED,
            now,
          });
          socket.emit('quiz:auto-submit', {
            attemptId,
            quizSetId: String(attempt.quizSetId),
            status: outcome.attempt.status,
            submittedAt: outcome.attempt.submittedAt?.toISOString() ?? now.toISOString(),
            reason: 'DEADLINE_REACHED',
          });
          return replyError(socket, ack, 'DEADLINE_PASSED', 'Quiz deadline has passed');
        }

        const question = await QuizQuestion.findOne({
          _id: questionId,
          quizSetId: attempt.quizSetId,
          isActive: true,
        }).lean();
        if (!question) {
          return replyError(socket, ack, 'INVALID_QUESTION', 'Question not found in this set');
        }

        const selectedOptionId =
          payload.selectedOptionId === undefined
            ? undefined
            : payload.selectedOptionId === null || payload.selectedOptionId === ''
              ? null
              : String(payload.selectedOptionId);

        if (selectedOptionId) {
          const validOpt = question.options.some((o) => o.optionId === selectedOptionId);
          if (!validOpt) {
            return replyError(socket, ack, 'INVALID_OPTION', 'Option does not belong to question');
          }
        }

        let answer = await QuizAnswer.findOne({
          attemptId: attempt._id,
          questionId: question._id,
        });
        if (!answer) {
          answer = new QuizAnswer({
            attemptId: attempt._id,
            quizSetId: attempt.quizSetId,
            questionId: question._id,
            studentId: attempt.studentId,
            firstOpenedAt: now,
            lastOpenedAt: now,
          });
        }

        if (selectedOptionId !== undefined) {
          answer.selectedOptionId = selectedOptionId;
          answer.answeredAt = selectedOptionId ? now : null;
        }
        if (typeof payload.isMarkedForReview === 'boolean') {
          answer.isMarkedForReview = payload.isMarkedForReview;
        }

        if (answer.selectedOptionId && answer.isMarkedForReview) {
          answer.answerStatus = QuizAnswerStatus.ANSWERED_AND_MARKED;
        } else if (answer.selectedOptionId) {
          answer.answerStatus = QuizAnswerStatus.ANSWERED;
        } else if (answer.isMarkedForReview) {
          answer.answerStatus = QuizAnswerStatus.MARKED_FOR_REVIEW;
        } else {
          answer.answerStatus = QuizAnswerStatus.SKIPPED;
        }

        await answer.save();
        attempt.lastActivityAt = now;
        await attempt.save();

        const data = {
          attemptId,
          questionId,
          selectedOptionId: answer.selectedOptionId ?? null,
          answerStatus: answer.answerStatus,
          isMarkedForReview: answer.isMarkedForReview,
          remainingMs: computeRemainingMs(attempt.deadlineAt, now),
          serverTime: now.toISOString(),
        };
        if (typeof ack === 'function') ack({ ok: true, data });
      } catch (err) {
        replyError(
          socket,
          ack,
          'ANSWER_UPDATE_FAILED',
          err instanceof Error ? err.message : 'Failed to save answer'
        );
      }
    }
  );

  /**
   * CLIENT -> SERVER: quiz:heartbeat
   */
  socket.on(
    'quiz:heartbeat',
    async (payload: { attemptId?: string; questionId?: string } = {}, ack?: AckFn) => {
      if (!guardRate(ack)) return;
      try {
        const attemptId = String(payload?.attemptId || '');
        if (!isValidObjectId(attemptId)) {
          return replyError(socket, ack, 'INVALID_ATTEMPT', 'Valid attemptId is required');
        }
        const res = await recordQuizHeartbeat({
          attemptId,
          studentId: userId,
          questionId:
            payload?.questionId && isValidObjectId(payload.questionId)
              ? payload.questionId
              : undefined,
        });

        if (res.expired) {
          const outcome = await finalizeQuizAttempt({
            attemptId,
            finalStatus: QuizAttemptStatus.AUTO_SUBMITTED,
          });
          emitToQuizAttempt(attemptId, 'quiz:auto-submit', {
            attemptId,
            quizSetId: String(outcome.attempt.quizSetId),
            status: outcome.attempt.status,
            submittedAt: outcome.attempt.submittedAt?.toISOString(),
            reason: 'DEADLINE_REACHED',
          });
          emitToQuizAttempt(attemptId, 'quiz:result-ready', {
            attemptId,
            quizSetId: String(outcome.attempt.quizSetId),
            submittedAt: outcome.result.submittedAt.toISOString(),
          });
          if (typeof ack === 'function') ack({ ok: true, data: { ...res, autoSubmitted: true } });
          return;
        }

        socket.emit('quiz:timer-sync', {
          attemptId,
          deadlineAt: res.deadlineAt,
          remainingMs: res.remainingMs,
          serverTime: res.serverTime,
        });
        if (res.remainingMs <= DEADLINE_WARNING_MS && res.remainingMs > 0) {
          socket.emit('quiz:deadline-warning', {
            attemptId,
            remainingMs: res.remainingMs,
            deadlineAt: res.deadlineAt,
          });
        }
        if (typeof ack === 'function') ack({ ok: true, data: res });
      } catch (err) {
        replyError(
          socket,
          ack,
          'HEARTBEAT_FAILED',
          err instanceof Error ? err.message : 'Heartbeat failed'
        );
      }
    }
  );

  /**
   * CLIENT -> SERVER: quiz:submit
   */
  socket.on('quiz:submit', async (payload: { attemptId?: string } = {}, ack?: AckFn) => {
    if (!guardRate(ack)) return;
    try {
      const attemptId = String(payload?.attemptId || '');
      if (!isValidObjectId(attemptId)) {
        return replyError(socket, ack, 'INVALID_ATTEMPT', 'Valid attemptId is required');
      }
      const existing = await QuizAttempt.findById(attemptId).select('studentId quizSetId').lean();
      if (!existing) return replyError(socket, ack, 'NOT_FOUND', 'Quiz attempt not found');
      if (String(existing.studentId) !== userId) {
        return replyError(socket, ack, 'FORBIDDEN', 'You do not own this quiz attempt');
      }

      const outcome = await finalizeQuizAttempt({
        attemptId,
        finalStatus: QuizAttemptStatus.SUBMITTED,
      });

      const readyPayload = {
        attemptId,
        quizSetId: String(outcome.attempt.quizSetId),
        status: outcome.attempt.status,
        submittedAt: outcome.result.submittedAt.toISOString(),
      };
      emitToQuizAttempt(attemptId, 'quiz:result-ready', readyPayload);
      if (typeof ack === 'function') ack({ ok: true, data: readyPayload });
    } catch (err) {
      replyError(
        socket,
        ack,
        'SUBMIT_FAILED',
        err instanceof Error ? err.message : 'Failed to submit quiz'
      );
    }
  });

  // On disconnect: DO NOT submit the attempt. Keep it active until its fixed deadline.
  socket.on('disconnect', () => {
    socket.data.joinedAttempts?.clear();
  });
}
