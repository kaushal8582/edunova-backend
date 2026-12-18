import { Types } from 'mongoose';
import {
  QuizAvailabilityStatus,
  QuizAttemptStatus,
  QuizLanguage,
  QuizSetStatus,
} from '../../../constants/quiz.constants';
import {
  cancelQuizSetDeadlineJob,
  cancelQuizSetStartReminderJob,
  scheduleQuizSetDeadlineJob,
  scheduleQuizSetStartReminderJob,
} from '../../../infrastructure/queues/bullmq';
import { ApiError } from '../../../utils/ApiError';
import {
  AcademicLevel,
  AcademicSession,
  Chapter,
  EducationCategory,
  ExamAuthority,
  Institution,
  Program,
  Subject,
} from '../../pyq/models';
import { QuizAttempt } from '../models/quiz-attempt.model';
import { QuizJoin } from '../models/quiz-join.model';
import { QuizQuestion } from '../models/quiz-question.model';
import { QuizSet, type IQuizSet } from '../models/quiz-set.model';
import { safeDeleteQuizImageIfUnreferenced } from '../utils/image-upload';
import { serializeQuestionForAdmin, serializeQuizSet } from '../utils/quiz-helpers';

const POPULATE_SET_REFS = [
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

async function assertAcademicReferences(input: {
  educationCategoryId?: string;
  authorityId?: string;
  institutionId?: string | null;
  programId?: string | null;
  academicLevelId?: string | null;
  academicSessionId?: string | null;
  subjectId?: string;
  subjectIds?: string[];
  chapterId?: string | null;
}) {
  const checks: Promise<void>[] = [];
  if (input.educationCategoryId) {
    checks.push(
      EducationCategory.exists({ _id: input.educationCategoryId }).then((ok) => {
        if (!ok) throw ApiError.badRequest('Selected education category does not exist');
      })
    );
  }
  if (input.authorityId) {
    checks.push(
      ExamAuthority.exists({ _id: input.authorityId }).then((ok) => {
        if (!ok) throw ApiError.badRequest('Selected board/university/authority does not exist');
      })
    );
  }
  const subjectIds = [
    ...new Set(
      [
        ...(Array.isArray(input.subjectIds) ? input.subjectIds : []),
        ...(input.subjectId ? [input.subjectId] : []),
      ].map(String)
    ),
  ];
  for (const sid of subjectIds) {
    checks.push(
      Subject.exists({ _id: sid }).then((ok) => {
        if (!ok) throw ApiError.badRequest(`Selected subject does not exist (${sid})`);
      })
    );
  }
  if (input.institutionId) {
    checks.push(
      Institution.exists({ _id: input.institutionId }).then((ok) => {
        if (!ok) throw ApiError.badRequest('Selected institution does not exist');
      })
    );
  }
  if (input.programId) {
    checks.push(
      Program.exists({ _id: input.programId }).then((ok) => {
        if (!ok) throw ApiError.badRequest('Selected program does not exist');
      })
    );
  }
  if (input.academicLevelId) {
    checks.push(
      AcademicLevel.exists({ _id: input.academicLevelId }).then((ok) => {
        if (!ok) throw ApiError.badRequest('Selected academic level/class/semester does not exist');
      })
    );
  }
  if (input.academicSessionId) {
    checks.push(
      AcademicSession.exists({ _id: input.academicSessionId }).then((ok) => {
        if (!ok) throw ApiError.badRequest('Selected academic session does not exist');
      })
    );
  }
  if (input.chapterId) {
    checks.push(
      Chapter.exists({ _id: input.chapterId }).then((ok) => {
        if (!ok) throw ApiError.badRequest('Selected chapter does not exist');
      })
    );
  }
  await Promise.all(checks);
}

export async function recalculateQuizSetTotals(quizSetId: string): Promise<void> {
  const [set, activeQuestions] = await Promise.all([
    QuizSet.findById(quizSetId),
    QuizQuestion.find({ quizSetId, isActive: true }).select('marks').lean(),
  ]);
  if (!set) return;

  const totalQuestions = activeQuestions.length;
  const totalMarks =
    Math.round(
      activeQuestions.reduce(
        (sum, q) => sum + (typeof q.marks === 'number' ? q.marks : set.positiveMarks),
        0
      ) * 100
    ) / 100;

  set.totalQuestions = totalQuestions;
  set.totalMarks = totalMarks;
  await set.save();
}

export async function createQuizSet(
  input: Record<string, unknown>,
  userId: string
) {
  await assertAcademicReferences(input as Parameters<typeof assertAcademicReferences>[0]);

  const startAt = new Date(String(input.startAt));
  const endAt = new Date(String(input.endAt));
  if (endAt.getTime() <= startAt.getTime()) {
    throw ApiError.badRequest('endAt must be later than startAt');
  }

  const created = await QuizSet.create({
    title: input.title,
    description: input.description ?? '',
    instructions: input.instructions ?? '',
    educationCategoryId: new Types.ObjectId(String(input.educationCategoryId)),
    authorityId: new Types.ObjectId(String(input.authorityId)),
    institutionId: input.institutionId ? new Types.ObjectId(String(input.institutionId)) : null,
    programId: input.programId ? new Types.ObjectId(String(input.programId)) : null,
    academicLevelId: input.academicLevelId
      ? new Types.ObjectId(String(input.academicLevelId))
      : null,
    academicSessionId: input.academicSessionId
      ? new Types.ObjectId(String(input.academicSessionId))
      : null,
    subjectId: input.subjectId ? new Types.ObjectId(String(input.subjectId)) : null,
    subjectIds: (Array.isArray(input.subjectIds) ? input.subjectIds : [])
      .filter(Boolean)
      .map((id) => new Types.ObjectId(String(id))),
    isMixedSubjects: Boolean(input.isMixedSubjects),
    chapterId: input.chapterId ? new Types.ObjectId(String(input.chapterId)) : null,
    difficulty: input.difficulty,
    passingMarks: Number(input.passingMarks ?? 0),
    positiveMarks: Number(input.positiveMarks ?? 1),
    negativeMarkingEnabled: Boolean(input.negativeMarkingEnabled),
    negativeMarks: Number(input.negativeMarks ?? 0),
    maxAttempts: Number(input.maxAttempts ?? 1),
    allowQuestionNavigation: input.allowQuestionNavigation !== false,
    allowMarkForReview: input.allowMarkForReview !== false,
    allowAnswerReview: input.allowAnswerReview !== false,
    resultVisibility: input.resultVisibility,
    answerReviewPolicy: input.answerReviewPolicy,
    explanationVisibility: input.explanationVisibility,
    defaultLanguage: input.defaultLanguage ?? QuizLanguage.EN,
    requireBothLanguages: Boolean(input.requireBothLanguages),
    startAt,
    endAt,
    timezone: String(input.timezone || 'Asia/Kolkata'),
    status: QuizSetStatus.DRAFT,
    createdBy: new Types.ObjectId(userId),
    updatedBy: new Types.ObjectId(userId),
  } as never);

  const populated = await QuizSet.findById(created._id).populate(POPULATE_SET_REFS).lean();
  return serializeQuizSet(populated!);
}

export async function listAdminQuizSets(query: {
  page?: number;
  limit?: number;
  search?: string;
  educationCategoryId?: string;
  authorityId?: string;
  programId?: string;
  academicLevelId?: string;
  subjectId?: string;
  status?: string;
  startFrom?: string;
  startTo?: string;
}) {
  const page = Math.max(1, query.page ?? 1);
  const limit = Math.min(100, Math.max(1, query.limit ?? 20));
  const now = new Date();

  const filter: Record<string, unknown> = {};
  if (query.educationCategoryId) filter.educationCategoryId = query.educationCategoryId;
  if (query.authorityId) filter.authorityId = query.authorityId;
  if (query.programId) filter.programId = query.programId;
  if (query.academicLevelId) filter.academicLevelId = query.academicLevelId;
  if (query.subjectId) {
    filter.$or = [{ subjectId: query.subjectId }, { subjectIds: query.subjectId }];
  }
  if (query.search) {
    filter.title = { $regex: query.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
  }

  if (query.status) {
    if (query.status === QuizAvailabilityStatus.UPCOMING) {
      filter.status = QuizSetStatus.PUBLISHED;
      filter.startAt = { $gt: now };
    } else if (query.status === QuizAvailabilityStatus.LIVE) {
      filter.status = QuizSetStatus.PUBLISHED;
      filter.startAt = { $lte: now };
      filter.endAt = { $gt: now };
    } else if (query.status === QuizAvailabilityStatus.COMPLETED) {
      filter.status = QuizSetStatus.PUBLISHED;
      filter.endAt = { $lte: now };
    } else {
      filter.status = query.status;
    }
  }

  if (query.startFrom || query.startTo) {
    const startRange: Record<string, Date> = {
      ...((filter.startAt as Record<string, Date>) || {}),
    };
    if (query.startFrom) startRange.$gte = new Date(query.startFrom);
    if (query.startTo) startRange.$lte = new Date(query.startTo);
    filter.startAt = startRange;
  }

  const [docs, total] = await Promise.all([
    QuizSet.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate(POPULATE_SET_REFS)
      .lean(),
    QuizSet.countDocuments(filter),
  ]);

  const setIds = docs.map((d) => d._id);
  const attemptCounts = await QuizAttempt.aggregate<{
    _id: Types.ObjectId;
    total: number;
    active: number;
  }>([
    { $match: { quizSetId: { $in: setIds } } },
    {
      $group: {
        _id: '$quizSetId',
        total: { $sum: 1 },
        active: {
          $sum: {
            $cond: [{ $eq: ['$status', QuizAttemptStatus.IN_PROGRESS] }, 1, 0],
          },
        },
      },
    },
  ]);
  const countsMap = new Map(attemptCounts.map((c) => [String(c._id), c]));

  return {
    items: docs.map((d) => {
      const counts = countsMap.get(String(d._id));
      return {
        ...serializeQuizSet(d, now),
        attemptsCount: counts?.total ?? 0,
        activeAttemptsCount: counts?.active ?? 0,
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

export async function getAdminQuizSetById(setId: string) {
  const doc = await QuizSet.findById(setId).populate(POPULATE_SET_REFS).lean();
  if (!doc) throw ApiError.notFound('Quiz set not found');

  const [attemptsCount, activeAttemptsCount] = await Promise.all([
    QuizAttempt.countDocuments({ quizSetId: setId }),
    QuizAttempt.countDocuments({ quizSetId: setId, status: QuizAttemptStatus.IN_PROGRESS }),
  ]);

  return {
    ...serializeQuizSet(doc),
    attemptsCount,
    activeAttemptsCount,
  };
}

export async function updateQuizSet(
  setId: string,
  input: Record<string, unknown>,
  userId: string
) {
  const set = await QuizSet.findById(setId);
  if (!set) throw ApiError.notFound('Quiz set not found');

  await assertAcademicReferences(input as Parameters<typeof assertAcademicReferences>[0]);

  const nextStartAt = input.startAt ? new Date(String(input.startAt)) : set.startAt;
  const nextEndAt = input.endAt ? new Date(String(input.endAt)) : set.endAt;
  if (nextEndAt.getTime() <= nextStartAt.getTime()) {
    throw ApiError.badRequest('endAt must be later than startAt');
  }

  const scheduleChanged =
    nextStartAt.getTime() !== set.startAt.getTime() ||
    nextEndAt.getTime() !== set.endAt.getTime();

  const activeAttemptsCount = await QuizAttempt.countDocuments({
    quizSetId: set._id,
    status: QuizAttemptStatus.IN_PROGRESS,
  });

  if (scheduleChanged && activeAttemptsCount > 0 && !input.forceReschedule) {
    throw ApiError.conflict(
      `Cannot modify availability schedule while ${activeAttemptsCount} active student attempt(s) are in progress. Pass forceReschedule=true to confirm rescheduling.`
    );
  }

  const previousScheduleVersion = set.scheduleVersion;

  const updatableFields: Array<keyof IQuizSet> = [
    'title',
    'description',
    'instructions',
    'difficulty',
    'passingMarks',
    'positiveMarks',
    'negativeMarkingEnabled',
    'negativeMarks',
    'maxAttempts',
    'allowQuestionNavigation',
    'allowMarkForReview',
    'allowAnswerReview',
    'resultVisibility',
    'answerReviewPolicy',
    'explanationVisibility',
    'defaultLanguage',
    'requireBothLanguages',
    'timezone',
  ];

  for (const field of updatableFields) {
    if (input[field] !== undefined) {
      (set as unknown as Record<string, unknown>)[field] = input[field];
    }
  }

  const refFields = [
    'educationCategoryId',
    'authorityId',
    'institutionId',
    'programId',
    'academicLevelId',
    'academicSessionId',
    'subjectId',
    'chapterId',
  ] as const;

  for (const rf of refFields) {
    if (input[rf] !== undefined) {
      (set as unknown as Record<string, unknown>)[rf] = input[rf]
        ? new Types.ObjectId(String(input[rf]))
        : null;
    }
  }

  if (Array.isArray(input.subjectIds) || input.isMixedSubjects !== undefined) {
    const ids = Array.isArray(input.subjectIds)
      ? (input.subjectIds as string[])
          .filter(Boolean)
          .map((id) => new Types.ObjectId(String(id)))
      : [];
    if (Array.isArray(input.subjectIds)) {
      set.subjectIds = ids;
    }
    set.isMixedSubjects =
      input.isMixedSubjects !== undefined
        ? Boolean(input.isMixedSubjects)
        : ids.length > 1;
    if (input.subjectId !== undefined) {
      set.subjectId = input.subjectId
        ? new Types.ObjectId(String(input.subjectId))
        : null;
    } else if (Array.isArray(input.subjectIds)) {
      set.subjectId = ids[0] ?? null;
    }
  }

  if (scheduleChanged) {
    set.startAt = nextStartAt;
    set.endAt = nextEndAt;
    set.scheduleVersion = (set.scheduleVersion || 1) + 1;
  }

  set.updatedBy = new Types.ObjectId(userId);
  await set.save();

  // If forcefully rescheduled while attempts are active, sync active attempts' fixed deadlineAt.
  if (scheduleChanged && activeAttemptsCount > 0 && input.forceReschedule) {
    await QuizAttempt.updateMany(
      { quizSetId: set._id, status: QuizAttemptStatus.IN_PROGRESS },
      { $set: { deadlineAt: nextEndAt } }
    );
  }

  if (scheduleChanged && set.status === QuizSetStatus.PUBLISHED) {
    await cancelQuizSetDeadlineJob(setId, previousScheduleVersion);
    await cancelQuizSetStartReminderJob(setId, previousScheduleVersion);
    await scheduleQuizSetDeadlineJob({
      quizSetId: setId,
      scheduleVersion: set.scheduleVersion,
      endAt: set.endAt,
    });
    await scheduleQuizSetStartReminderJob({
      quizSetId: setId,
      scheduleVersion: set.scheduleVersion,
      startAt: set.startAt,
    });
    // Allow re-notifying joiners after a reschedule.
    await QuizJoin.updateMany(
      { quizSetId: set._id },
      { $set: { reminderSentAt: null } }
    );
  }

  const populated = await QuizSet.findById(set._id).populate(POPULATE_SET_REFS).lean();
  return serializeQuizSet(populated!);
}

export async function publishQuizSet(setId: string, userId: string) {
  const set = await QuizSet.findById(setId);
  if (!set) throw ApiError.notFound('Quiz set not found');
  if (set.status === QuizSetStatus.ARCHIVED) {
    throw ApiError.badRequest('Archived quiz sets cannot be published. Restore to draft first.');
  }

  if (!set.startAt || !set.endAt || set.endAt.getTime() <= set.startAt.getTime()) {
    throw ApiError.badRequest('Published sets must have valid startAt and endAt (endAt > startAt)');
  }

  const activeQuestions = await QuizQuestion.find({ quizSetId: set._id, isActive: true }).lean();
  if (activeQuestions.length === 0) {
    throw ApiError.badRequest('Add at least one active question before publishing');
  }

  for (const q of activeQuestions) {
    const hasEn = Boolean(q.questionText?.en?.trim());
    const hasHi = Boolean(q.questionText?.hi?.trim());
    if (set.requireBothLanguages && (!hasEn || !hasHi)) {
      throw ApiError.badRequest(
        `Question #${q.order} must have both English and Hindi text before publishing`
      );
    }
    if (!hasEn && !hasHi && !q.questionImage?.storageKey) {
      throw ApiError.badRequest(`Question #${q.order} must have text or an image`);
    }
    if (!q.options || q.options.length < 2) {
      throw ApiError.badRequest(`Question #${q.order} must have at least 2 options`);
    }
    if (!q.options.some((o) => o.optionId === q.correctOptionId)) {
      throw ApiError.badRequest(`Question #${q.order} has an invalid correct option`);
    }
  }

  await recalculateQuizSetTotals(setId);
  const refreshed = (await QuizSet.findById(setId))!;

  if (refreshed.passingMarks > refreshed.totalMarks) {
    throw ApiError.badRequest(
      `Passing marks (${refreshed.passingMarks}) cannot exceed total marks (${refreshed.totalMarks})`
    );
  }

  refreshed.status = QuizSetStatus.PUBLISHED;
  refreshed.publishedBy = new Types.ObjectId(userId);
  refreshed.publishedAt = new Date();
  refreshed.updatedBy = new Types.ObjectId(userId);
  await refreshed.save();

  await scheduleQuizSetDeadlineJob({
    quizSetId: setId,
    scheduleVersion: refreshed.scheduleVersion,
    endAt: refreshed.endAt,
  });
  await scheduleQuizSetStartReminderJob({
    quizSetId: setId,
    scheduleVersion: refreshed.scheduleVersion,
    startAt: refreshed.startAt,
  });

  const populated = await QuizSet.findById(setId).populate(POPULATE_SET_REFS).lean();
  return serializeQuizSet(populated!);
}

export async function unpublishQuizSet(setId: string, userId: string) {
  const set = await QuizSet.findById(setId);
  if (!set) throw ApiError.notFound('Quiz set not found');

  const activeAttempts = await QuizAttempt.countDocuments({
    quizSetId: set._id,
    status: QuizAttemptStatus.IN_PROGRESS,
  });
  if (activeAttempts > 0) {
    throw ApiError.conflict(
      `Cannot unpublish while ${activeAttempts} student attempt(s) are currently in progress`
    );
  }

  set.status = QuizSetStatus.DRAFT;
  set.updatedBy = new Types.ObjectId(userId);
  await set.save();

  await cancelQuizSetDeadlineJob(setId, set.scheduleVersion);
  await cancelQuizSetStartReminderJob(setId, set.scheduleVersion);

  const populated = await QuizSet.findById(setId).populate(POPULATE_SET_REFS).lean();
  return serializeQuizSet(populated!);
}

export async function archiveQuizSet(setId: string, userId: string) {
  const set = await QuizSet.findById(setId);
  if (!set) throw ApiError.notFound('Quiz set not found');

  set.status = QuizSetStatus.ARCHIVED;
  set.archivedAt = new Date();
  set.updatedBy = new Types.ObjectId(userId);
  await set.save();

  await cancelQuizSetDeadlineJob(setId, set.scheduleVersion);

  const populated = await QuizSet.findById(setId).populate(POPULATE_SET_REFS).lean();
  return serializeQuizSet(populated!);
}

export async function deleteQuizSet(setId: string) {
  const set = await QuizSet.findById(setId);
  if (!set) throw ApiError.notFound('Quiz set not found');

  const attemptCount = await QuizAttempt.countDocuments({ quizSetId: set._id });
  if (attemptCount > 0) {
    throw ApiError.conflict(
      'Cannot permanently delete a quiz set that has student attempts. Archive it instead.'
    );
  }

  const questions = await QuizQuestion.find({ quizSetId: set._id }).lean();
  const keysToCheck: string[] = [];
  for (const q of questions) {
    if (q.questionImage?.storageKey) keysToCheck.push(q.questionImage.storageKey);
    if (q.explanationImage?.storageKey) keysToCheck.push(q.explanationImage.storageKey);
    for (const opt of q.options || []) {
      if (opt.image?.storageKey) keysToCheck.push(opt.image.storageKey);
    }
  }

  await QuizQuestion.deleteMany({ quizSetId: set._id });
  await QuizSet.deleteOne({ _id: set._id });
  await cancelQuizSetDeadlineJob(setId, set.scheduleVersion);

  for (const key of keysToCheck) {
    await safeDeleteQuizImageIfUnreferenced(key);
  }

  return { deleted: true, id: setId };
}

export async function getAdminQuizSetPreview(setId: string) {
  const setDoc = await QuizSet.findById(setId).populate(POPULATE_SET_REFS).lean();
  if (!setDoc) throw ApiError.notFound('Quiz set not found');

  const questions = await QuizQuestion.find({ quizSetId: setId, isActive: true })
    .sort({ order: 1 })
    .lean();

  const serializedQuestions = await Promise.all(questions.map(serializeQuestionForAdmin));

  return {
    set: serializeQuizSet(setDoc),
    questions: serializedQuestions,
  };
}
