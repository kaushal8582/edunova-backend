import { QuizAttemptStatus } from '../../../constants/quiz.constants';
import { emitToQuizAttempt } from '../../../infrastructure/realtime/socket';
import { QuizAttempt } from '../models/quiz-attempt.model';
import { finalizeQuizAttempt } from '../services/quiz-scoring.service';

const BATCH_SIZE = 50;

export interface DeadlineProcessSummary {
  processed: number;
  failed: number;
  attemptIds: string[];
}

/**
 * Processes all active (IN_PROGRESS) attempts for a single quiz set whose fixed deadline has passed.
 * Runs in safe batches and is 100% idempotent.
 */
export async function processQuizSetDeadline(
  quizSetId: string,
  now: Date = new Date()
): Promise<DeadlineProcessSummary> {
  let processed = 0;
  let failed = 0;
  const attemptIds: string[] = [];

  while (true) {
    const batch = await QuizAttempt.find({
      quizSetId,
      status: QuizAttemptStatus.IN_PROGRESS,
      deadlineAt: { $lte: now },
    })
      .select('_id')
      .limit(BATCH_SIZE)
      .lean();

    if (batch.length === 0) break;

    for (const row of batch) {
      const attemptId = String(row._id);
      try {
        const outcome = await finalizeQuizAttempt({
          attemptId,
          finalStatus: QuizAttemptStatus.AUTO_SUBMITTED,
          now,
        });
        processed += 1;
        attemptIds.push(attemptId);

        emitToQuizAttempt(attemptId, 'quiz:auto-submit', {
          attemptId,
          quizSetId,
          status: outcome.attempt.status,
          submittedAt: outcome.attempt.submittedAt?.toISOString() ?? now.toISOString(),
          reason: 'DEADLINE_REACHED',
        });
        emitToQuizAttempt(attemptId, 'quiz:result-ready', {
          attemptId,
          quizSetId,
          submittedAt: outcome.result.submittedAt.toISOString(),
        });
      } catch (err) {
        failed += 1;
        console.error(
          `[quiz-deadline] failed to auto-submit attempt ${attemptId}:`,
          err instanceof Error ? err.message : err
        );
      }
    }

    if (batch.length < BATCH_SIZE) break;
  }

  return { processed, failed, attemptIds };
}

/**
 * Recovery sweeper: finds any IN_PROGRESS attempts across all sets whose deadline has passed
 * (e.g., after a worker restart or Redis outage) and auto-submits them safely in batches.
 */
export async function reconcileExpiredQuizAttempts(
  now: Date = new Date()
): Promise<DeadlineProcessSummary> {
  let processed = 0;
  let failed = 0;
  const attemptIds: string[] = [];

  while (true) {
    const batch = await QuizAttempt.find({
      status: QuizAttemptStatus.IN_PROGRESS,
      deadlineAt: { $lte: now },
    })
      .select('_id quizSetId')
      .limit(BATCH_SIZE)
      .lean();

    if (batch.length === 0) break;

    for (const row of batch) {
      const attemptId = String(row._id);
      const quizSetId = String(row.quizSetId);
      try {
        const outcome = await finalizeQuizAttempt({
          attemptId,
          finalStatus: QuizAttemptStatus.AUTO_SUBMITTED,
          now,
        });
        processed += 1;
        attemptIds.push(attemptId);

        emitToQuizAttempt(attemptId, 'quiz:auto-submit', {
          attemptId,
          quizSetId,
          status: outcome.attempt.status,
          submittedAt: outcome.attempt.submittedAt?.toISOString() ?? now.toISOString(),
          reason: 'DEADLINE_RECONCILED',
        });
        emitToQuizAttempt(attemptId, 'quiz:result-ready', {
          attemptId,
          quizSetId,
          submittedAt: outcome.result.submittedAt.toISOString(),
        });
      } catch (err) {
        failed += 1;
        console.error(
          `[quiz-reconcile] failed to auto-submit attempt ${attemptId}:`,
          err instanceof Error ? err.message : err
        );
      }
    }

    if (batch.length < BATCH_SIZE) break;
  }

  return { processed, failed, attemptIds };
}
