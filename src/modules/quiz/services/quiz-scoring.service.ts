import { QuizAttemptStatus } from '../../../constants/quiz.constants';
import { ApiError } from '../../../utils/ApiError';
import { QuizAnswer } from '../models/quiz-answer.model';
import { QuizAttempt, type IQuizAttempt } from '../models/quiz-attempt.model';
import { QuizQuestion } from '../models/quiz-question.model';
import { QuizResult, type IQuizResult } from '../models/quiz-result.model';
import { QuizSet } from '../models/quiz-set.model';
import { invalidateLeaderboardCachesForSet } from './quiz-leaderboard.service';
import { closeActiveQuestionSession } from './quiz-time-tracking.service';

export interface FinalizeAttemptOutcome {
  attempt: IQuizAttempt;
  result: IQuizResult;
  alreadyFinalized: boolean;
}

/**
 * Idempotently scores and finalizes an attempt (manual submit OR deadline auto-submit).
 * Uses an atomic status transition from IN_PROGRESS so concurrent manual submit + worker
 * auto-submit can never double-score or create duplicate QuizResult records.
 */
export async function finalizeQuizAttempt(params: {
  attemptId: string;
  finalStatus:
    | typeof QuizAttemptStatus.SUBMITTED
    | typeof QuizAttemptStatus.AUTO_SUBMITTED
    | typeof QuizAttemptStatus.EXPIRED;
  now?: Date;
}): Promise<FinalizeAttemptOutcome> {
  const now = params.now ?? new Date();

  const existing = await QuizAttempt.findById(params.attemptId);
  if (!existing) {
    throw ApiError.notFound('Quiz attempt not found');
  }

  const effectiveSubmittedAt =
    now.getTime() > existing.deadlineAt.getTime() ? new Date(existing.deadlineAt) : now;

  // Atomic transition from IN_PROGRESS → finalStatus
  const claimed = await QuizAttempt.findOneAndUpdate(
    {
      _id: existing._id,
      status: QuizAttemptStatus.IN_PROGRESS,
    },
    {
      $set: {
        status: params.finalStatus,
        submittedAt: effectiveSubmittedAt,
        lastActivityAt: effectiveSubmittedAt,
      },
    },
    { new: true }
  );

  if (!claimed) {
    // Already finalized by another request or worker — return existing result idempotently.
    const latestAttempt = (await QuizAttempt.findById(existing._id))!;
    let existingResult = await QuizResult.findOne({ attemptId: existing._id });
    if (!existingResult) {
      // Rare race: another worker claimed status moments ago and is finishing result write.
      // Wait briefly then re-fetch; if still missing, compute safely via upsert below.
      await new Promise((r) => setTimeout(r, 150));
      existingResult = await QuizResult.findOne({ attemptId: existing._id });
    }
    if (existingResult) {
      return { attempt: latestAttempt, result: existingResult, alreadyFinalized: true };
    }
  }

  const attempt = claimed ?? (await QuizAttempt.findById(existing._id))!;

  // Close any open question session capped at effectiveSubmittedAt.
  await closeActiveQuestionSession(attempt, effectiveSubmittedAt);

  const [quizSet, questions, answers] = await Promise.all([
    QuizSet.findById(attempt.quizSetId).lean(),
    QuizQuestion.find({ quizSetId: attempt.quizSetId, isActive: true }).sort({ order: 1 }).lean(),
    QuizAnswer.find({ attemptId: attempt._id }),
  ]);

  if (!quizSet) {
    throw ApiError.notFound('Quiz set not found');
  }

  const answerByQuestionId = new Map(answers.map((a) => [String(a.questionId), a]));

  let totalMarks = 0;
  let obtainedMarks = 0;
  let correctCount = 0;
  let incorrectCount = 0;
  let skippedCount = 0;
  let summedQuestionTimeMs = 0;

  const bulkOps: Parameters<typeof QuizAnswer.bulkWrite>[0] = [];

  for (const q of questions) {
    const qMarks = typeof q.marks === 'number' ? q.marks : quizSet.positiveMarks;
    const qNeg = quizSet.negativeMarkingEnabled
      ? typeof q.negativeMarks === 'number'
        ? q.negativeMarks
        : quizSet.negativeMarks
      : 0;
    totalMarks += qMarks;

    const ans = answerByQuestionId.get(String(q._id));
    if (ans) {
      summedQuestionTimeMs += ans.totalTimeSpentMs || 0;
    }

    const selected = ans?.selectedOptionId?.trim() || null;
    if (!selected) {
      skippedCount += 1;
      if (ans) {
        bulkOps.push({
          updateOne: {
            filter: { _id: ans._id },
            update: { $set: { isCorrect: null, marksAwarded: 0 } },
          },
        });
      }
      continue;
    }

    const isCorrect = selected === q.correctOptionId;
    if (isCorrect) {
      correctCount += 1;
      obtainedMarks += qMarks;
      bulkOps.push({
        updateOne: {
          filter: { _id: ans!._id },
          update: { $set: { isCorrect: true, marksAwarded: qMarks } },
        },
      });
    } else {
      incorrectCount += 1;
      obtainedMarks -= qNeg;
      bulkOps.push({
        updateOne: {
          filter: { _id: ans!._id },
          update: { $set: { isCorrect: false, marksAwarded: -qNeg } },
        },
      });
    }
  }

  if (bulkOps.length > 0) {
    await QuizAnswer.bulkWrite(bulkOps);
  }

  const roundedObtained = Math.round(obtainedMarks * 100) / 100;
  const roundedTotal = Math.round(totalMarks * 100) / 100;
  const percentage =
    roundedTotal > 0 ? Math.round((roundedObtained / roundedTotal) * 10000) / 100 : 0;
  const attemptedCount = correctCount + incorrectCount;
  const accuracy =
    attemptedCount > 0 ? Math.round((correctCount / attemptedCount) * 10000) / 100 : 0;
  const elapsedWallMs = Math.max(
    0,
    effectiveSubmittedAt.getTime() - new Date(attempt.startedAt).getTime()
  );
  const totalTimeSpentMs = summedQuestionTimeMs > 0 ? summedQuestionTimeMs : elapsedWallMs;
  const passed = roundedObtained >= (quizSet.passingMarks ?? 0);

  attempt.totalMarks = roundedTotal;
  attempt.score = roundedObtained;
  attempt.correctCount = correctCount;
  attempt.incorrectCount = incorrectCount;
  attempt.skippedCount = skippedCount;
  attempt.accuracy = accuracy;
  attempt.totalTimeSpentMs = totalTimeSpentMs;
  attempt.passed = passed;
  await attempt.save();

  // Upsert QuizResult on unique attemptId so duplicate results are impossible.
  const result = await QuizResult.findOneAndUpdate(
    { attemptId: attempt._id },
    {
      $setOnInsert: {
        attemptId: attempt._id,
        quizSetId: attempt.quizSetId,
        studentId: attempt.studentId,
        attemptNumber: attempt.attemptNumber,
        educationCategoryId: quizSet.educationCategoryId,
        authorityId: quizSet.authorityId,
        institutionId: quizSet.institutionId ?? null,
        programId: quizSet.programId ?? null,
        academicLevelId: quizSet.academicLevelId ?? null,
        subjectId: quizSet.subjectId,
        totalMarks: roundedTotal,
        obtainedMarks: roundedObtained,
        percentage,
        correctCount,
        incorrectCount,
        skippedCount,
        accuracy,
        totalTimeSpentMs,
        passed,
        submissionType: attempt.status,
        submittedAt: effectiveSubmittedAt,
      },
    },
    { upsert: true, new: true }
  );

  await invalidateLeaderboardCachesForSet(quizSet);

  return {
    attempt,
    result: result!,
    alreadyFinalized: !claimed,
  };
}
