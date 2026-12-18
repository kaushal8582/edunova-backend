import { Types } from 'mongoose';
import { getRedis, RedisKeys } from '../../../config/redis';
import {
  QUIZ_LEADERBOARD_CACHE_TTL_SECONDS,
  QuizAttemptStatus,
  QuizSetStatus,
} from '../../../constants/quiz.constants';
import { ApiError } from '../../../utils/ApiError';
import { UserProfile } from '../../users/models/user-profile.model';
import { User } from '../../users/models/user.model';
import { QuizResult } from '../models/quiz-result.model';
import { QuizSet, type IQuizSet } from '../models/quiz-set.model';

export interface LeaderboardEntry {
  rank: number;
  studentId: string;
  studentName: string;
  obtainedMarks: number;
  totalMarks: number;
  percentage: number;
  accuracy: number;
  totalTimeSpentMs: number;
  attemptsCount?: number;
  setsCompleted?: number;
  submittedAt: string | null;
}

export interface LeaderboardResponse {
  scope: 'set' | 'subject' | 'level' | 'program' | 'overall';
  scopeId: string | null;
  items: LeaderboardEntry[];
  myRank: LeaderboardEntry | null;
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
  cached: boolean;
}

async function getRedisSafe() {
  try {
    const r = getRedis();
    if (r.status === 'ready') return r;
    return null;
  } catch {
    return null;
  }
}

async function getScopeVersion(scopeKey: string): Promise<string> {
  const r = await getRedisSafe();
  if (!r) return '0';
  try {
    return (await r.get(RedisKeys.quizLeaderboardVersion(scopeKey))) ?? '0';
  } catch {
    return '0';
  }
}

export async function invalidateLeaderboardCachesForSet(
  set: Pick<IQuizSet, '_id' | 'subjectId' | 'academicLevelId' | 'programId'>
): Promise<void> {
  const r = await getRedisSafe();
  if (!r) return;
  const keys = [
    RedisKeys.quizLeaderboardVersion(`set:${String(set._id)}`),
    RedisKeys.quizLeaderboardVersion('overall:all'),
  ];
  if (set.subjectId) {
    keys.push(RedisKeys.quizLeaderboardVersion(`subject:${String(set.subjectId)}`));
  }
  if (set.academicLevelId) {
    keys.push(RedisKeys.quizLeaderboardVersion(`level:${String(set.academicLevelId)}`));
  }
  if (set.programId) {
    keys.push(RedisKeys.quizLeaderboardVersion(`program:${String(set.programId)}`));
  }
  try {
    const multi = r.multi();
    for (const k of keys) multi.incr(k);
    await multi.exec();
  } catch {
    // Cache invalidation failure should never block submission.
  }
}

async function hydrateStudentNames(studentIds: string[]): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  if (!studentIds.length) return map;
  const objIds = studentIds.map((id) => new Types.ObjectId(id));
  const [profiles, users] = await Promise.all([
    UserProfile.find({ userId: { $in: objIds } })
      .select('userId fullName displayName')
      .lean(),
    User.find({ _id: { $in: objIds } })
      .select('_id email')
      .lean(),
  ]);
  for (const u of users) {
    map.set(String(u._id), u.email.split('@')[0] || 'Student');
  }
  for (const p of profiles) {
    const name = (p.fullName || p.displayName || '').trim();
    if (name) map.set(String(p.userId), name);
  }
  return map;
}

export async function getSetLeaderboard(params: {
  quizSetId: string;
  page?: number;
  limit?: number;
  includeUnpublished?: boolean;
  currentStudentId?: string;
}): Promise<LeaderboardResponse> {
  const page = Math.max(1, params.page ?? 1);
  const limit = Math.min(100, Math.max(1, params.limit ?? 20));

  const quizSet = await QuizSet.findById(params.quizSetId).lean();
  if (!quizSet) {
    throw ApiError.notFound('Quiz set not found');
  }
  if (!params.includeUnpublished && quizSet.status !== QuizSetStatus.PUBLISHED) {
    throw ApiError.forbidden('Leaderboard is not available for unpublished sets');
  }

  const scopeKey = `set:${params.quizSetId}`;
  const version = await getScopeVersion(scopeKey);
  const cacheKey = `${RedisKeys.quizSetLeaderboard(params.quizSetId, page, limit)}:v${version}`;
  const r = await getRedisSafe();

  let rankedAll: Omit<LeaderboardEntry, 'studentName'>[] | null = null;
  let cached = false;

  if (r && !params.currentStudentId) {
    try {
      const hit = await r.get(cacheKey);
      if (hit) {
        return { ...(JSON.parse(hit) as LeaderboardResponse), cached: true };
      }
    } catch {
      // Fallback to DB.
    }
  }

  // Best eligible attempt per student for this set, with deterministic tie-breaking.
  const rows = await QuizResult.aggregate<{
    _id: Types.ObjectId;
    obtainedMarks: number;
    totalMarks: number;
    percentage: number;
    accuracy: number;
    totalTimeSpentMs: number;
    submittedAt: Date;
    attemptsCount: number;
  }>([
    {
      $match: {
        quizSetId: new Types.ObjectId(params.quizSetId),
        submissionType: {
          $in: [QuizAttemptStatus.SUBMITTED, QuizAttemptStatus.AUTO_SUBMITTED],
        },
      },
    },
    {
      $sort: {
        obtainedMarks: -1,
        accuracy: -1,
        totalTimeSpentMs: 1,
        submittedAt: 1,
      },
    },
    {
      $group: {
        _id: '$studentId',
        obtainedMarks: { $first: '$obtainedMarks' },
        totalMarks: { $first: '$totalMarks' },
        percentage: { $first: '$percentage' },
        accuracy: { $first: '$accuracy' },
        totalTimeSpentMs: { $first: '$totalTimeSpentMs' },
        submittedAt: { $first: '$submittedAt' },
        attemptsCount: { $sum: 1 },
      },
    },
    {
      $sort: {
        obtainedMarks: -1,
        accuracy: -1,
        totalTimeSpentMs: 1,
        submittedAt: 1,
      },
    },
  ]);

  rankedAll = rows.map((row, idx) => ({
    rank: idx + 1,
    studentId: String(row._id),
    obtainedMarks: row.obtainedMarks,
    totalMarks: row.totalMarks,
    percentage: row.percentage,
    accuracy: row.accuracy,
    totalTimeSpentMs: row.totalTimeSpentMs,
    attemptsCount: row.attemptsCount,
    submittedAt: row.submittedAt ? new Date(row.submittedAt).toISOString() : null,
  }));

  const total = rankedAll.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const slice = rankedAll.slice((page - 1) * limit, page * limit);
  const myRow = params.currentStudentId
    ? rankedAll.find((e) => e.studentId === params.currentStudentId) ?? null
    : null;

  const idsToHydrate = Array.from(
    new Set([...slice.map((e) => e.studentId), ...(myRow ? [myRow.studentId] : [])])
  );
  const names = await hydrateStudentNames(idsToHydrate);

  const items: LeaderboardEntry[] = slice.map((e) => ({
    ...e,
    studentName: names.get(e.studentId) ?? 'Student',
  }));
  const myRank: LeaderboardEntry | null = myRow
    ? { ...myRow, studentName: names.get(myRow.studentId) ?? 'Student' }
    : null;

  const response: LeaderboardResponse = {
    scope: 'set',
    scopeId: params.quizSetId,
    items,
    myRank,
    pagination: { page, limit, total, totalPages },
    cached,
  };

  if (r && !params.currentStudentId) {
    try {
      await r.set(
        cacheKey,
        JSON.stringify(response),
        'EX',
        QUIZ_LEADERBOARD_CACHE_TTL_SECONDS
      );
    } catch {
      // Ignore cache write errors.
    }
  }

  return response;
}

export async function getScopedLeaderboard(params: {
  scope: 'subject' | 'level' | 'program' | 'overall';
  scopeId?: string;
  page?: number;
  limit?: number;
  currentStudentId?: string;
}): Promise<LeaderboardResponse> {
  const page = Math.max(1, params.page ?? 1);
  const limit = Math.min(100, Math.max(1, params.limit ?? 20));

  if (params.scope !== 'overall' && !params.scopeId) {
    throw ApiError.badRequest(`scopeId is required for ${params.scope} leaderboard`);
  }

  // Restrict to published sets only so unpublished sets never leak.
  const publishedSets = await QuizSet.find({ status: QuizSetStatus.PUBLISHED })
    .select('_id')
    .lean();
  const publishedSetIds = publishedSets.map((s) => s._id);

  const match: Record<string, unknown> = {
    quizSetId: { $in: publishedSetIds },
    submissionType: {
      $in: [QuizAttemptStatus.SUBMITTED, QuizAttemptStatus.AUTO_SUBMITTED],
    },
  };
  if (params.scope === 'subject' && params.scopeId) {
    match.subjectId = new Types.ObjectId(params.scopeId);
  } else if (params.scope === 'level' && params.scopeId) {
    match.academicLevelId = new Types.ObjectId(params.scopeId);
  } else if (params.scope === 'program' && params.scopeId) {
    match.programId = new Types.ObjectId(params.scopeId);
  }

  const scopeKey = `${params.scope}:${params.scopeId ?? 'all'}`;
  const version = await getScopeVersion(scopeKey);
  const cacheKey = `${RedisKeys.quizScopedLeaderboard(
    params.scope,
    params.scopeId ?? 'all',
    page,
    limit
  )}:v${version}`;
  const r = await getRedisSafe();

  if (r && !params.currentStudentId) {
    try {
      const hit = await r.get(cacheKey);
      if (hit) {
        return { ...(JSON.parse(hit) as LeaderboardResponse), cached: true };
      }
    } catch {
      // Fallback to DB.
    }
  }

  // First take each student's best attempt per quiz set, then aggregate across sets in scope.
  const rows = await QuizResult.aggregate<{
    _id: Types.ObjectId;
    obtainedMarks: number;
    totalMarks: number;
    avgAccuracy: number;
    totalTimeSpentMs: number;
    setsCompleted: number;
    latestSubmittedAt: Date;
  }>([
    { $match: match },
    {
      $sort: {
        obtainedMarks: -1,
        accuracy: -1,
        totalTimeSpentMs: 1,
        submittedAt: 1,
      },
    },
    {
      $group: {
        _id: { studentId: '$studentId', quizSetId: '$quizSetId' },
        obtainedMarks: { $first: '$obtainedMarks' },
        totalMarks: { $first: '$totalMarks' },
        accuracy: { $first: '$accuracy' },
        totalTimeSpentMs: { $first: '$totalTimeSpentMs' },
        submittedAt: { $first: '$submittedAt' },
      },
    },
    {
      $group: {
        _id: '$_id.studentId',
        obtainedMarks: { $sum: '$obtainedMarks' },
        totalMarks: { $sum: '$totalMarks' },
        avgAccuracy: { $avg: '$accuracy' },
        totalTimeSpentMs: { $sum: '$totalTimeSpentMs' },
        setsCompleted: { $sum: 1 },
        latestSubmittedAt: { $max: '$submittedAt' },
      },
    },
    {
      $sort: {
        obtainedMarks: -1,
        avgAccuracy: -1,
        totalTimeSpentMs: 1,
        latestSubmittedAt: 1,
      },
    },
  ]);

  const rankedAll = rows.map((row, idx) => {
    const pct =
      row.totalMarks > 0 ? Math.round((row.obtainedMarks / row.totalMarks) * 10000) / 100 : 0;
    return {
      rank: idx + 1,
      studentId: String(row._id),
      obtainedMarks: Math.round(row.obtainedMarks * 100) / 100,
      totalMarks: Math.round(row.totalMarks * 100) / 100,
      percentage: pct,
      accuracy: Math.round((row.avgAccuracy ?? 0) * 100) / 100,
      totalTimeSpentMs: row.totalTimeSpentMs,
      setsCompleted: row.setsCompleted,
      submittedAt: row.latestSubmittedAt ? new Date(row.latestSubmittedAt).toISOString() : null,
    };
  });

  const total = rankedAll.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const slice = rankedAll.slice((page - 1) * limit, page * limit);
  const myRow = params.currentStudentId
    ? rankedAll.find((e) => e.studentId === params.currentStudentId) ?? null
    : null;

  const idsToHydrate = Array.from(
    new Set([...slice.map((e) => e.studentId), ...(myRow ? [myRow.studentId] : [])])
  );
  const names = await hydrateStudentNames(idsToHydrate);

  const response: LeaderboardResponse = {
    scope: params.scope,
    scopeId: params.scopeId ?? null,
    items: slice.map((e) => ({ ...e, studentName: names.get(e.studentId) ?? 'Student' })),
    myRank: myRow ? { ...myRow, studentName: names.get(myRow.studentId) ?? 'Student' } : null,
    pagination: { page, limit, total, totalPages },
    cached: false,
  };

  if (r && !params.currentStudentId) {
    try {
      await r.set(
        cacheKey,
        JSON.stringify(response),
        'EX',
        QUIZ_LEADERBOARD_CACHE_TTL_SECONDS
      );
    } catch {
      // Ignore cache write errors.
    }
  }

  return response;
}
