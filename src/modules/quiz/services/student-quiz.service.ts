import { Types } from 'mongoose';
import {
  AnswerReviewPolicy,
  ExplanationVisibility,
  QuizAnswerStatus,
  QuizAttemptStatus,
  QuizAvailabilityStatus,
  QuizLanguage,
  QuizSetStatus,
  ResultVisibility,
} from '../../../constants/quiz.constants';
import { emitToQuizAttempt } from '../../../infrastructure/realtime/socket';
import { ApiError } from '../../../utils/ApiError';
import { UserProfile } from '../../users/models/user-profile.model';
import { QuizAnswer } from '../models/quiz-answer.model';
import { QuizAttempt, type IQuizAttempt } from '../models/quiz-attempt.model';
import { QuizJoin } from '../models/quiz-join.model';
import { QuizQuestion } from '../models/quiz-question.model';
import { QuizResult } from '../models/quiz-result.model';
import { QuizSet, type IQuizSet } from '../models/quiz-set.model';
import {
  computeAvailabilityStatus,
  computeRemainingMs,
  serializeQuestionForStudent,
  serializeQuizSet,
} from '../utils/quiz-helpers';
import {
  isInsideStartReminderWindow,
  notifyJoinedStudentStartReminder,
} from './quiz-start-reminder.service';
import { finalizeQuizAttempt } from './quiz-scoring.service';

const POPULATE_STUDENT_SET_REFS = [
  { path: 'educationCategoryId', select: 'name label' },
  { path: 'authorityId', select: 'name shortName type' },
  { path: 'institutionId', select: 'name institutionType' },
  { path: 'programId', select: 'name shortName' },
  { path: 'academicLevelId', select: 'name levelType' },
  { path: 'academicSessionId', select: 'name startYear endYear' },
  { path: 'subjectId', select: 'name code' },
  { path: 'subjectIds', select: 'name code' },
  { path: 'chapterId', select: 'name' },
];

async function getStudentInstitutionId(studentId: string): Promise<Types.ObjectId | null> {
  const profile = await UserProfile.findOne({ userId: studentId })
    .select('education.institutionId')
    .lean();
  const inst = profile?.education?.institutionId;
  return inst ? new Types.ObjectId(String(inst)) : null;
}

function buildInstitutionVisibilityFilter(studentInstitutionId: Types.ObjectId | null) {
  if (studentInstitutionId) {
    return {
      $or: [
        { institutionId: null },
        { institutionId: { $exists: false } },
        { institutionId: studentInstitutionId },
      ],
    };
  }
  return {
    $or: [{ institutionId: null }, { institutionId: { $exists: false } }],
  };
}

function assertStudentEligibleForSet(
  set: Pick<IQuizSet, 'status' | 'institutionId'>,
  studentInstitutionId: Types.ObjectId | null
) {
  if (set.status !== QuizSetStatus.PUBLISHED) {
    throw ApiError.notFound('Quiz set is not available');
  }
  if (set.institutionId) {
    if (!studentInstitutionId || String(set.institutionId) !== String(studentInstitutionId)) {
      throw ApiError.forbidden('This quiz set is restricted to students of a specific institution');
    }
  }
}

export async function listStudentQuizSets(
  studentId: string,
  query: {
    page?: number;
    limit?: number;
    search?: string;
    educationCategoryId?: string;
    authorityId?: string;
    programId?: string;
    academicLevelId?: string;
    subjectId?: string;
    availability?: string;
  }
) {
  const page = Math.max(1, query.page ?? 1);
  const limit = Math.min(100, Math.max(1, query.limit ?? 20));
  const now = new Date();

  const studentInstitutionId = await getStudentInstitutionId(studentId);
  const filter: Record<string, unknown> = {
    status: QuizSetStatus.PUBLISHED,
    ...buildInstitutionVisibilityFilter(studentInstitutionId),
  };

  if (query.educationCategoryId) filter.educationCategoryId = query.educationCategoryId;
  if (query.authorityId) filter.authorityId = query.authorityId;
  if (query.programId) filter.programId = query.programId;
  if (query.academicLevelId) filter.academicLevelId = query.academicLevelId;
  if (query.subjectId) {
    // Match primary subject OR any subject in a mixed set
    filter.$or = [{ subjectId: query.subjectId }, { subjectIds: query.subjectId }];
  }
  if (query.search) {
    filter.title = { $regex: query.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
  }

  if (query.availability === QuizAvailabilityStatus.UPCOMING) {
    filter.startAt = { $gt: now };
  } else if (query.availability === QuizAvailabilityStatus.LIVE) {
    filter.startAt = { $lte: now };
    filter.endAt = { $gt: now };
  } else if (query.availability === QuizAvailabilityStatus.COMPLETED) {
    filter.endAt = { $lte: now };
  }

  const [docs, total] = await Promise.all([
    QuizSet.find(filter)
      .sort({ startAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate(POPULATE_STUDENT_SET_REFS)
      .lean(),
    QuizSet.countDocuments(filter),
  ]);

  const setIds = docs.map((d) => d._id);
  const studentObjId = new Types.ObjectId(studentId);
  const [myAttempts, myJoins] = await Promise.all([
    QuizAttempt.find({
      studentId: studentObjId,
      quizSetId: { $in: setIds },
    })
      .select('quizSetId status score attemptNumber deadlineAt')
      .lean(),
    QuizJoin.find({
      studentId: studentObjId,
      quizSetId: { $in: setIds },
    })
      .select('quizSetId joinedAt')
      .lean(),
  ]);

  const bySet = new Map<string, typeof myAttempts>();
  for (const a of myAttempts) {
    const key = String(a.quizSetId);
    const list = bySet.get(key) ?? [];
    list.push(a);
    bySet.set(key, list);
  }
  const joinedSetIds = new Set(myJoins.map((j) => String(j.quizSetId)));

  return {
    items: docs.map((d) => {
      const serialized = serializeQuizSet(d, now);
      const list = bySet.get(serialized.id) ?? [];
      const active = list.find(
        (a) =>
          a.status === QuizAttemptStatus.IN_PROGRESS &&
          new Date(a.deadlineAt).getTime() > now.getTime()
      );
      const completed = list.filter((a) => a.status !== QuizAttemptStatus.IN_PROGRESS);
      const bestScore = completed.length
        ? Math.max(...completed.map((a) => a.score ?? 0))
        : null;
      const hasJoined = joinedSetIds.has(serialized.id);
      const isOpen =
        serialized.availabilityStatus === QuizAvailabilityStatus.UPCOMING ||
        serialized.availabilityStatus === QuizAvailabilityStatus.LIVE;
      return {
        ...serialized,
        myAttemptsUsed: list.length,
        myActiveAttemptId: active ? String(active._id) : null,
        myBestScore: bestScore,
        hasJoined,
        canJoin: isOpen && !hasJoined,
        canStart:
          serialized.availabilityStatus === QuizAvailabilityStatus.LIVE &&
          hasJoined &&
          !active &&
          list.length < serialized.maxAttempts,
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

export async function getStudentQuizSetDetail(studentId: string, setId: string) {
  const now = new Date();
  const [doc, studentInstitutionId] = await Promise.all([
    QuizSet.findById(setId).populate(POPULATE_STUDENT_SET_REFS).lean(),
    getStudentInstitutionId(studentId),
  ]);
  if (!doc) throw ApiError.notFound('Quiz set not found');

  assertStudentEligibleForSet(doc, studentInstitutionId);

  const studentObjId = new Types.ObjectId(studentId);
  const [myAttempts, join] = await Promise.all([
    QuizAttempt.find({
      quizSetId: doc._id,
      studentId: studentObjId,
    })
      .sort({ attemptNumber: -1 })
      .select(
        'attemptNumber status startedAt deadlineAt submittedAt score totalMarks accuracy totalTimeSpentMs passed'
      )
      .lean(),
    QuizJoin.findOne({ quizSetId: doc._id, studentId: studentObjId })
      .select('joinedAt')
      .lean(),
  ]);

  const active = myAttempts.find(
    (a) =>
      a.status === QuizAttemptStatus.IN_PROGRESS &&
      new Date(a.deadlineAt).getTime() > now.getTime()
  );
  const serialized = serializeQuizSet(doc, now);
  const hasJoined = Boolean(join);
  const isOpen =
    serialized.availabilityStatus === QuizAvailabilityStatus.UPCOMING ||
    serialized.availabilityStatus === QuizAvailabilityStatus.LIVE;

  return {
    ...serialized,
    attemptPolicy: {
      maxAttempts: serialized.maxAttempts,
      attemptsUsed: myAttempts.length,
      attemptsRemaining: Math.max(0, serialized.maxAttempts - myAttempts.length),
      allowQuestionNavigation: serialized.allowQuestionNavigation,
      allowMarkForReview: serialized.allowMarkForReview,
      allowAnswerReview: serialized.allowAnswerReview,
      resultVisibility: serialized.resultVisibility,
      answerReviewPolicy: serialized.answerReviewPolicy,
      explanationVisibility: serialized.explanationVisibility,
    },
    activeAttemptId: active ? String(active._id) : null,
    hasJoined,
    joinedAt: join?.joinedAt ? new Date(join.joinedAt).toISOString() : null,
    canJoin: isOpen && !hasJoined,
    canStart:
      serialized.availabilityStatus === QuizAvailabilityStatus.LIVE &&
      hasJoined &&
      !active &&
      myAttempts.length < serialized.maxAttempts,
    attempts: myAttempts.map((a) => ({
      id: String(a._id),
      attemptNumber: a.attemptNumber,
      status: a.status,
      startedAt: a.startedAt,
      deadlineAt: a.deadlineAt,
      submittedAt: a.submittedAt ?? null,
    })),
  };
}

export async function joinStudentQuizSet(params: {
  studentId: string;
  setId: string;
  now?: Date;
}) {
  const now = params.now ?? new Date();
  const [set, studentInstitutionId] = await Promise.all([
    QuizSet.findById(params.setId).lean(),
    getStudentInstitutionId(params.studentId),
  ]);
  if (!set) throw ApiError.notFound('Quiz set not found');

  assertStudentEligibleForSet(set, studentInstitutionId);

  const availability = computeAvailabilityStatus(set, now);
  if (availability === QuizAvailabilityStatus.COMPLETED) {
    throw ApiError.forbidden('This quiz set availability window has ended');
  }

  const studentObjId = new Types.ObjectId(params.studentId);
  let join = await QuizJoin.findOne({ quizSetId: set._id, studentId: studentObjId });
  let created = false;

  if (!join) {
    try {
      join = await QuizJoin.create({
        quizSetId: set._id,
        studentId: studentObjId,
        joinedAt: now,
      });
      created = true;
    } catch (err) {
      const mongoErr = err as { code?: number };
      if (mongoErr?.code === 11000) {
        join = await QuizJoin.findOne({ quizSetId: set._id, studentId: studentObjId });
      } else {
        throw err;
      }
    }
  }

  if (!join) {
    throw ApiError.internal('Failed to join quiz set');
  }

  // Late join inside the T−5 window → notify immediately.
  if (isInsideStartReminderWindow(new Date(set.startAt), now) && !join.reminderSentAt) {
    await notifyJoinedStudentStartReminder({
      studentId: params.studentId,
      quizSetId: String(set._id),
      title: set.title,
      startAt: new Date(set.startAt),
      timezone: set.timezone,
      scheduleVersion: set.scheduleVersion ?? 1,
      joinId: String(join._id),
    });
  }

  return {
    quizSetId: String(set._id),
    hasJoined: true,
    joinedAt: join.joinedAt.toISOString(),
    created,
    availabilityStatus: availability,
    canStart:
      availability === QuizAvailabilityStatus.LIVE &&
      (await QuizAttempt.countDocuments({
        quizSetId: set._id,
        studentId: studentObjId,
      })) < set.maxAttempts,
  };
}

export async function startStudentQuizAttempt(params: {
  studentId: string;
  setId: string;
  language?: QuizLanguage;
  now?: Date;
}) {
  const now = params.now ?? new Date();
  const [set, studentInstitutionId] = await Promise.all([
    QuizSet.findById(params.setId).lean(),
    getStudentInstitutionId(params.studentId),
  ]);
  if (!set) throw ApiError.notFound('Quiz set not found');

  assertStudentEligibleForSet(set, studentInstitutionId);

  const availability = computeAvailabilityStatus(set, now);
  if (availability === QuizAvailabilityStatus.UPCOMING) {
    throw ApiError.forbidden('This quiz set has not started yet');
  }
  if (availability === QuizAvailabilityStatus.COMPLETED) {
    throw ApiError.forbidden('This quiz set availability window has ended');
  }

  const studentObjId = new Types.ObjectId(params.studentId);

  const join = await QuizJoin.findOne({ quizSetId: set._id, studentId: studentObjId }).lean();
  if (!join) {
    throw ApiError.forbidden('Join this quiz first before starting an attempt');
  }

  // Check if student already has an IN_PROGRESS attempt for this set.
  const existingActive = await QuizAttempt.findOne({
    quizSetId: set._id,
    studentId: studentObjId,
    status: QuizAttemptStatus.IN_PROGRESS,
  });

  if (existingActive) {
    if (now.getTime() < existingActive.deadlineAt.getTime()) {
      throw ApiError.conflict(
        'You already have an active attempt in progress for this quiz set',
        [{ field: 'activeAttemptId', message: String(existingActive._id) }]
      );
    }
    // Past deadline: finalize it first before evaluating maxAttempts.
    await finalizeQuizAttempt({
      attemptId: String(existingActive._id),
      finalStatus: QuizAttemptStatus.AUTO_SUBMITTED,
      now,
    });
  }

  const totalAttemptsSoFar = await QuizAttempt.countDocuments({
    quizSetId: set._id,
    studentId: studentObjId,
  });
  if (totalAttemptsSoFar >= set.maxAttempts) {
    throw ApiError.forbidden(`Maximum attempts (${set.maxAttempts}) reached for this quiz set`);
  }

  const selectedLanguage = params.language ?? set.defaultLanguage ?? QuizLanguage.EN;

  // FIXED DEADLINE RULE: deadlineAt MUST always equal set.endAt (never startedAt + duration).
  let attempt;
  try {
    attempt = await QuizAttempt.create({
      quizSetId: set._id,
      studentId: studentObjId,
      attemptNumber: totalAttemptsSoFar + 1,
      status: QuizAttemptStatus.IN_PROGRESS,
      startedAt: now,
      deadlineAt: new Date(set.endAt),
      selectedLanguage,
      lastActivityAt: now,
      totalMarks: set.totalMarks,
    });
  } catch (err) {
    const mongoErr = err as { code?: number };
    if (mongoErr?.code === 11000) {
      throw ApiError.conflict('An active attempt already exists for this quiz set');
    }
    throw err;
  }

  const questions = await QuizQuestion.find({ quizSetId: set._id, isActive: true })
    .sort({ order: 1 })
    .lean();

  const safeQuestions = await Promise.all(
    questions.map((q) =>
      serializeQuestionForStudent(q, selectedLanguage, set.defaultLanguage, {
        includeCorrect: false,
        includeExplanation: false,
      })
    )
  );

  return {
    attempt: {
      id: String(attempt._id),
      quizSetId: String(set._id),
      attemptNumber: attempt.attemptNumber,
      status: attempt.status,
      selectedLanguage: attempt.selectedLanguage,
      startedAt: attempt.startedAt.toISOString(),
      deadlineAt: attempt.deadlineAt.toISOString(),
      remainingMs: computeRemainingMs(attempt.deadlineAt, now),
      serverTime: now.toISOString(),
    },
    set: {
      id: String(set._id),
      title: set.title,
      instructions: set.instructions ?? '',
      totalQuestions: safeQuestions.length,
      totalMarks: set.totalMarks,
      negativeMarkingEnabled: set.negativeMarkingEnabled,
      negativeMarks: set.negativeMarks,
      allowQuestionNavigation: set.allowQuestionNavigation,
      allowMarkForReview: set.allowMarkForReview,
      startAt: set.startAt.toISOString(),
      endAt: set.endAt.toISOString(),
    },
    questions: safeQuestions,
    answers: [],
  };
}

export async function getStudentQuizAttempt(params: {
  studentId: string;
  attemptId: string;
  lang?: QuizLanguage;
  now?: Date;
}) {
  const now = params.now ?? new Date();
  const foundAttempt = await QuizAttempt.findById(params.attemptId);
  if (!foundAttempt) throw ApiError.notFound('Quiz attempt not found');
  let attempt: IQuizAttempt = foundAttempt;
  if (String(attempt.studentId) !== params.studentId) {
    throw ApiError.forbidden('You do not have access to this quiz attempt');
  }

  // Enforce fixed deadline even if background worker hasn't run yet.
  if (
    attempt.status === QuizAttemptStatus.IN_PROGRESS &&
    now.getTime() >= attempt.deadlineAt.getTime()
  ) {
    const finalized = await finalizeQuizAttempt({
      attemptId: String(attempt._id),
      finalStatus: QuizAttemptStatus.AUTO_SUBMITTED,
      now,
    });
    attempt = finalized.attempt;
  }

  const [set, questions, answers] = await Promise.all([
    QuizSet.findById(attempt.quizSetId).lean(),
    QuizQuestion.find({ quizSetId: attempt.quizSetId, isActive: true })
      .sort({ order: 1 })
      .lean(),
    QuizAnswer.find({ attemptId: attempt._id }).lean(),
  ]);
  if (!set) throw ApiError.notFound('Quiz set not found');

  const lang = params.lang ?? attempt.selectedLanguage ?? set.defaultLanguage ?? QuizLanguage.EN;
  if (params.lang && params.lang !== attempt.selectedLanguage && attempt.status === QuizAttemptStatus.IN_PROGRESS) {
    attempt.selectedLanguage = params.lang;
    await attempt.save();
  }

  const safeQuestions = await Promise.all(
    questions.map((q) =>
      serializeQuestionForStudent(q, lang, set.defaultLanguage, {
        includeCorrect: false,
        includeExplanation: false,
      })
    )
  );

  return {
    attempt: {
      id: String(attempt._id),
      quizSetId: String(set._id),
      attemptNumber: attempt.attemptNumber,
      status: attempt.status,
      selectedLanguage: lang,
      startedAt: attempt.startedAt.toISOString(),
      deadlineAt: attempt.deadlineAt.toISOString(),
      submittedAt: attempt.submittedAt ? attempt.submittedAt.toISOString() : null,
      remainingMs:
        attempt.status === QuizAttemptStatus.IN_PROGRESS
          ? computeRemainingMs(attempt.deadlineAt, now)
          : 0,
      serverTime: now.toISOString(),
    },
    set: {
      id: String(set._id),
      title: set.title,
      instructions: set.instructions ?? '',
      totalQuestions: safeQuestions.length,
      totalMarks: set.totalMarks,
      negativeMarkingEnabled: set.negativeMarkingEnabled,
      negativeMarks: set.negativeMarks,
      allowQuestionNavigation: set.allowQuestionNavigation,
      allowMarkForReview: set.allowMarkForReview,
      startAt: set.startAt.toISOString(),
      endAt: set.endAt.toISOString(),
    },
    questions: safeQuestions,
    answers: answers.map((a) => ({
      questionId: String(a.questionId),
      selectedOptionId: a.selectedOptionId ?? null,
      answerStatus: a.answerStatus,
      isMarkedForReview: Boolean(a.isMarkedForReview),
      totalTimeSpentMs: a.totalTimeSpentMs ?? 0,
    })),
  };
}

export async function saveStudentQuizAnswer(params: {
  studentId: string;
  attemptId: string;
  questionId: string;
  selectedOptionId?: string | null;
  isMarkedForReview?: boolean;
  now?: Date;
}) {
  const now = params.now ?? new Date();
  const attempt = await QuizAttempt.findById(params.attemptId);
  if (!attempt) throw ApiError.notFound('Quiz attempt not found');
  if (String(attempt.studentId) !== params.studentId) {
    throw ApiError.forbidden('You do not have access to this quiz attempt');
  }
  if (attempt.status !== QuizAttemptStatus.IN_PROGRESS) {
    throw ApiError.conflict('Quiz attempt is already submitted and cannot be modified');
  }
  if (now.getTime() >= attempt.deadlineAt.getTime()) {
    await finalizeQuizAttempt({
      attemptId: String(attempt._id),
      finalStatus: QuizAttemptStatus.AUTO_SUBMITTED,
      now,
    });
    throw ApiError.conflict('Quiz deadline has passed. Your attempt has been automatically submitted.');
  }

  const question = await QuizQuestion.findOne({
    _id: params.questionId,
    quizSetId: attempt.quizSetId,
    isActive: true,
  }).lean();
  if (!question) {
    throw ApiError.badRequest('Question does not belong to this quiz set');
  }

  if (params.selectedOptionId) {
    const validOption = question.options.some((o) => o.optionId === params.selectedOptionId);
    if (!validOption) {
      throw ApiError.badRequest('Selected option does not belong to this question');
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

  if (params.selectedOptionId !== undefined) {
    answer.selectedOptionId = params.selectedOptionId;
    answer.answeredAt = params.selectedOptionId ? now : null;
  }
  if (typeof params.isMarkedForReview === 'boolean') {
    answer.isMarkedForReview = params.isMarkedForReview;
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

  return {
    attemptId: String(attempt._id),
    questionId: String(question._id),
    selectedOptionId: answer.selectedOptionId ?? null,
    answerStatus: answer.answerStatus,
    isMarkedForReview: answer.isMarkedForReview,
    remainingMs: computeRemainingMs(attempt.deadlineAt, now),
    deadlineAt: attempt.deadlineAt.toISOString(),
    serverTime: now.toISOString(),
  };
}

export async function submitStudentQuizAttempt(params: {
  studentId: string;
  attemptId: string;
  now?: Date;
}) {
  const attempt = await QuizAttempt.findById(params.attemptId).select('studentId quizSetId').lean();
  if (!attempt) throw ApiError.notFound('Quiz attempt not found');
  if (String(attempt.studentId) !== params.studentId) {
    throw ApiError.forbidden('You do not have access to this quiz attempt');
  }

  const outcome = await finalizeQuizAttempt({
    attemptId: params.attemptId,
    finalStatus: QuizAttemptStatus.SUBMITTED,
    now: params.now,
  });

  emitToQuizAttempt(params.attemptId, 'quiz:result-ready', {
    attemptId: params.attemptId,
    quizSetId: String(outcome.attempt.quizSetId),
    status: outcome.attempt.status,
    submittedAt: outcome.result.submittedAt.toISOString(),
  });

  return {
    attemptId: String(outcome.attempt._id),
    quizSetId: String(outcome.attempt.quizSetId),
    status: outcome.attempt.status,
    submittedAt: outcome.attempt.submittedAt?.toISOString() ?? null,
    alreadySubmitted: outcome.alreadyFinalized,
  };
}

export async function getStudentQuizResult(params: {
  studentId: string;
  attemptId: string;
  lang?: QuizLanguage;
  now?: Date;
}) {
  const now = params.now ?? new Date();
  const foundAttempt = await QuizAttempt.findById(params.attemptId);
  if (!foundAttempt) throw ApiError.notFound('Quiz attempt not found');
  let attempt: IQuizAttempt = foundAttempt;
  if (String(attempt.studentId) !== params.studentId) {
    throw ApiError.forbidden('You do not have access to this quiz result');
  }

  if (attempt.status === QuizAttemptStatus.IN_PROGRESS) {
    if (now.getTime() >= attempt.deadlineAt.getTime()) {
      const outcome = await finalizeQuizAttempt({
        attemptId: String(attempt._id),
        finalStatus: QuizAttemptStatus.AUTO_SUBMITTED,
        now,
      });
      attempt = outcome.attempt;
    } else {
      throw ApiError.badRequest('Attempt has not been submitted yet');
    }
  }

  const [set, result] = await Promise.all([
    QuizSet.findById(attempt.quizSetId).lean(),
    QuizResult.findOne({ attemptId: attempt._id }).lean(),
  ]);
  if (!set) throw ApiError.notFound('Quiz set not found');
  if (!result) throw ApiError.notFound('Quiz result is not ready yet');

  const endTimePassed = now.getTime() >= new Date(set.endAt).getTime();

  // Enforce resultVisibility policy
  if (set.resultVisibility === ResultVisibility.MANUAL) {
    return {
      available: false,
      reason: 'Results will be released manually by the administrator.',
      attemptId: String(attempt._id),
      status: attempt.status,
      submittedAt: attempt.submittedAt?.toISOString() ?? null,
    };
  }
  if (set.resultVisibility === ResultVisibility.AFTER_END_TIME && !endTimePassed) {
    return {
      available: false,
      reason: 'Results will be available after the quiz window closes.',
      availableAt: new Date(set.endAt).toISOString(),
      attemptId: String(attempt._id),
      status: attempt.status,
      submittedAt: attempt.submittedAt?.toISOString() ?? null,
    };
  }

  // Enforce answerReviewPolicy and explanationVisibility
  const canReviewAnswers =
    Boolean(set.allowAnswerReview) &&
    (set.answerReviewPolicy === AnswerReviewPolicy.AFTER_SUBMIT ||
      (set.answerReviewPolicy === AnswerReviewPolicy.AFTER_END_TIME && endTimePassed));

  const canViewExplanations =
    set.explanationVisibility === ExplanationVisibility.AFTER_SUBMIT ||
    (set.explanationVisibility === ExplanationVisibility.AFTER_END_TIME && endTimePassed);

  let review: unknown[] | null = null;
  if (canReviewAnswers) {
    const lang = params.lang ?? attempt.selectedLanguage ?? set.defaultLanguage ?? QuizLanguage.EN;
    const [questions, answers] = await Promise.all([
      QuizQuestion.find({ quizSetId: set._id, isActive: true }).sort({ order: 1 }).lean(),
      QuizAnswer.find({ attemptId: attempt._id }).lean(),
    ]);
    const ansMap = new Map(answers.map((a) => [String(a.questionId), a]));

    review = await Promise.all(
      questions.map(async (q) => {
        const serialized = await serializeQuestionForStudent(q, lang, set.defaultLanguage, {
          includeCorrect: true,
          includeExplanation: canViewExplanations,
        });
        const ans = ansMap.get(String(q._id));
        return {
          ...serialized,
          selectedOptionId: ans?.selectedOptionId ?? null,
          isCorrect: ans?.isCorrect ?? null,
          marksAwarded: ans?.marksAwarded ?? 0,
          isMarkedForReview: Boolean(ans?.isMarkedForReview),
          totalTimeSpentMs: ans?.totalTimeSpentMs ?? 0,
        };
      })
    );
  }

  return {
    available: true,
    attemptId: String(attempt._id),
    quizSetId: String(set._id),
    quizSetTitle: set.title,
    attemptNumber: attempt.attemptNumber,
    status: attempt.status,
    submittedAt: result.submittedAt.toISOString(),
    totalMarks: result.totalMarks,
    obtainedMarks: result.obtainedMarks,
    passingMarks: set.passingMarks,
    percentage: result.percentage,
    correctCount: result.correctCount,
    incorrectCount: result.incorrectCount,
    skippedCount: result.skippedCount,
    accuracy: result.accuracy,
    totalTimeSpentMs: result.totalTimeSpentMs,
    passed: result.passed,
    canReviewAnswers,
    canViewExplanations,
    review,
  };
}
