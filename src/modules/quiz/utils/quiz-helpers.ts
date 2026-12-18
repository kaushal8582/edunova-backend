import { getEnv } from '../../../config/env';
import {
  QuizAvailabilityStatus,
  QuizLanguage,
  QuizSetStatus,
} from '../../../constants/quiz.constants';
import { getObjectStorage } from '../../../infrastructure/storage';
import type { IBilingualText, IQuizImageAsset, IQuizQuestion } from '../models/quiz-question.model';
import type { IQuizSet } from '../models/quiz-set.model';

export function computeAvailabilityStatus(
  set: Pick<IQuizSet, 'startAt' | 'endAt'>,
  now: Date = new Date()
): QuizAvailabilityStatus {
  const t = now.getTime();
  if (t < new Date(set.startAt).getTime()) return QuizAvailabilityStatus.UPCOMING;
  if (t >= new Date(set.endAt).getTime()) return QuizAvailabilityStatus.COMPLETED;
  return QuizAvailabilityStatus.LIVE;
}

export function computeRemainingMs(endAt: Date | string, now: Date = new Date()): number {
  return Math.max(0, new Date(endAt).getTime() - now.getTime());
}

export function resolveBilingualText(
  bilingual: IBilingualText | undefined | null,
  preferred: QuizLanguage = QuizLanguage.EN,
  fallback: QuizLanguage = QuizLanguage.EN
): string {
  if (!bilingual) return '';
  const primaryVal = (bilingual[preferred] || '').trim();
  if (primaryVal) return primaryVal;
  const fallbackVal = (bilingual[fallback] || '').trim();
  if (fallbackVal) return fallbackVal;
  const other = preferred === QuizLanguage.EN ? bilingual.hi : bilingual.en;
  return (other || '').trim();
}

export interface SignedImageView {
  url: string;
  mimeType: string;
  sizeBytes: number;
  originalFileName: string;
  expiresInSeconds: number;
}

export async function signQuizImageAsset(
  asset?: IQuizImageAsset | null
): Promise<SignedImageView | null> {
  if (!asset || !asset.storageKey) return null;
  const storage = getObjectStorage();
  const expiresInSeconds = getEnv().STORAGE_READ_URL_EXPIRES_SECONDS;
  const signed = await storage.createDownloadUrl({
    key: asset.storageKey,
    expiresInSeconds,
    filename: asset.originalFileName,
    disposition: 'inline',
  });
  return {
    url: signed.url,
    mimeType: asset.mimeType,
    sizeBytes: asset.sizeBytes,
    originalFileName: asset.originalFileName,
    expiresInSeconds: signed.expiresInSeconds,
  };
}

function refObj(val: unknown): Record<string, unknown> | null {
  if (!val || typeof val !== 'object') return null;
  const obj = val as Record<string, unknown>;
  if (!obj._id) return null;
  return {
    id: String(obj._id),
    ...(obj.name !== undefined ? { name: obj.name } : {}),
    ...(obj.label !== undefined ? { label: obj.label } : {}),
    ...(obj.shortName !== undefined ? { shortName: obj.shortName } : {}),
    ...(obj.code !== undefined ? { code: obj.code } : {}),
    ...(obj.type !== undefined ? { type: obj.type } : {}),
    ...(obj.levelType !== undefined ? { levelType: obj.levelType } : {}),
  };
}

function refId(val: unknown): string | null {
  if (!val) return null;
  if (typeof val === 'object' && '_id' in (val as Record<string, unknown>)) {
    return String((val as Record<string, unknown>)._id);
  }
  return String(val);
}

export function serializeQuizSet(
  doc: IQuizSet | Record<string, unknown>,
  now: Date = new Date()
) {
  const d = doc as Record<string, unknown>;
  const startAt = new Date(d.startAt as string | Date);
  const endAt = new Date(d.endAt as string | Date);
  const availabilityStatus = computeAvailabilityStatus({ startAt, endAt }, now);
  const windowMinutes = Math.max(0, Math.round((endAt.getTime() - startAt.getTime()) / 60000));
  const status = d.status as QuizSetStatus;

  return {
    id: String(d._id ?? d.id),
    title: d.title,
    description: d.description ?? '',
    instructions: d.instructions ?? '',
    educationCategoryId: refId(d.educationCategoryId),
    educationCategory: refObj(d.educationCategoryId),
    authorityId: refId(d.authorityId),
    authority: refObj(d.authorityId),
    institutionId: refId(d.institutionId),
    institution: refObj(d.institutionId),
    programId: refId(d.programId),
    program: refObj(d.programId),
    academicLevelId: refId(d.academicLevelId),
    academicLevel: refObj(d.academicLevelId),
    academicSessionId: refId(d.academicSessionId),
    academicSession: refObj(d.academicSessionId),
    subjectId: refId(d.subjectId),
    subject: refObj(d.subjectId),
    subjectIds: Array.isArray(d.subjectIds)
      ? d.subjectIds.map((s: unknown) => refId(s)).filter(Boolean)
      : refId(d.subjectId)
        ? [refId(d.subjectId)]
        : [],
    subjects: Array.isArray(d.subjectIds)
      ? d.subjectIds.map((s: unknown) => refObj(s)).filter(Boolean)
      : refObj(d.subjectId)
        ? [refObj(d.subjectId)]
        : [],
    isMixedSubjects: Boolean(
      d.isMixedSubjects ?? (Array.isArray(d.subjectIds) && d.subjectIds.length > 1)
    ),
    chapterId: refId(d.chapterId),
    chapter: refObj(d.chapterId),
    difficulty: d.difficulty,
    totalQuestions: Number(d.totalQuestions ?? 0),
    totalMarks: Number(d.totalMarks ?? 0),
    passingMarks: Number(d.passingMarks ?? 0),
    positiveMarks: Number(d.positiveMarks ?? 1),
    negativeMarkingEnabled: Boolean(d.negativeMarkingEnabled),
    negativeMarks: Number(d.negativeMarks ?? 0),
    maxAttempts: Number(d.maxAttempts ?? 1),
    allowQuestionNavigation: d.allowQuestionNavigation !== false,
    allowMarkForReview: d.allowMarkForReview !== false,
    allowAnswerReview: d.allowAnswerReview !== false,
    resultVisibility: d.resultVisibility,
    answerReviewPolicy: d.answerReviewPolicy,
    explanationVisibility: d.explanationVisibility,
    defaultLanguage: d.defaultLanguage ?? QuizLanguage.EN,
    requireBothLanguages: Boolean(d.requireBothLanguages),
    startAt: startAt.toISOString(),
    endAt: endAt.toISOString(),
    timezone: d.timezone ?? getEnv().APP_TIMEZONE,
    scheduleVersion: d.scheduleVersion ?? 1,
    windowMinutes,
    status,
    availabilityStatus,
    displayStatus: status === QuizSetStatus.PUBLISHED ? availabilityStatus : status,
    remainingMs:
      availabilityStatus === QuizAvailabilityStatus.LIVE ? computeRemainingMs(endAt, now) : 0,
    startsInMs:
      availabilityStatus === QuizAvailabilityStatus.UPCOMING
        ? Math.max(0, startAt.getTime() - now.getTime())
        : 0,
    serverTime: now.toISOString(),
    publishedAt: d.publishedAt ? new Date(d.publishedAt as string | Date).toISOString() : null,
    archivedAt: d.archivedAt ? new Date(d.archivedAt as string | Date).toISOString() : null,
    createdAt: d.createdAt ? new Date(d.createdAt as string | Date).toISOString() : null,
    updatedAt: d.updatedAt ? new Date(d.updatedAt as string | Date).toISOString() : null,
  };
}

export async function serializeQuestionForAdmin(doc: IQuizQuestion | Record<string, unknown>) {
  const q = doc as unknown as IQuizQuestion;
  const [questionImage, explanationImage, options] = await Promise.all([
    signQuizImageAsset(q.questionImage),
    signQuizImageAsset(q.explanationImage),
    Promise.all(
      [...(q.options || [])]
        .sort((a, b) => a.order - b.order)
        .map(async (opt) => ({
          optionId: opt.optionId,
          text: { en: opt.text?.en ?? '', hi: opt.text?.hi ?? '' },
          image: await signQuizImageAsset(opt.image),
          order: opt.order,
        }))
    ),
  ]);

  return {
    id: String(q._id),
    quizSetId: String(q.quizSetId),
    questionType: q.questionType,
    questionText: { en: q.questionText?.en ?? '', hi: q.questionText?.hi ?? '' },
    questionImage,
    options,
    correctOptionId: q.correctOptionId,
    explanation: { en: q.explanation?.en ?? '', hi: q.explanation?.hi ?? '' },
    explanationImage,
    marks: q.marks,
    negativeMarks: q.negativeMarks ?? null,
    order: q.order,
    isActive: q.isActive !== false,
    createdAt: q.createdAt,
    updatedAt: q.updatedAt,
  };
}

/**
 * Safe student serializer: NEVER includes `correctOptionId` or `explanation` unless explicitly enabled.
 */
export async function serializeQuestionForStudent(
  doc: IQuizQuestion | Record<string, unknown>,
  preferredLang: QuizLanguage,
  fallbackLang: QuizLanguage,
  opts: { includeCorrect?: boolean; includeExplanation?: boolean } = {}
) {
  const q = doc as unknown as IQuizQuestion;
  const [questionImage, explanationImage, options] = await Promise.all([
    signQuizImageAsset(q.questionImage),
    opts.includeExplanation ? signQuizImageAsset(q.explanationImage) : Promise.resolve(null),
    Promise.all(
      [...(q.options || [])]
        .sort((a, b) => a.order - b.order)
        .map(async (opt) => ({
          optionId: opt.optionId,
          text: { en: opt.text?.en ?? '', hi: opt.text?.hi ?? '' },
          resolvedText: resolveBilingualText(opt.text, preferredLang, fallbackLang),
          image: await signQuizImageAsset(opt.image),
          order: opt.order,
        }))
    ),
  ]);

  return {
    id: String(q._id),
    questionType: q.questionType,
    questionText: { en: q.questionText?.en ?? '', hi: q.questionText?.hi ?? '' },
    resolvedQuestionText: resolveBilingualText(q.questionText, preferredLang, fallbackLang),
    questionImage,
    options,
    marks: q.marks,
    negativeMarks: q.negativeMarks ?? null,
    order: q.order,
    ...(opts.includeCorrect ? { correctOptionId: q.correctOptionId } : {}),
    ...(opts.includeExplanation
      ? {
          explanation: { en: q.explanation?.en ?? '', hi: q.explanation?.hi ?? '' },
          resolvedExplanation: resolveBilingualText(q.explanation, preferredLang, fallbackLang),
          explanationImage,
        }
      : {}),
  };
}
