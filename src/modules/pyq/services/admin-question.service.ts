import {
  QuestionStatus,
  SolutionSource,
  SolutionVerificationStatus,
  type QuestionDifficulty as QuestionDifficultyValue,
  type QuestionSourceType as QuestionSourceTypeValue,
  type QuestionType as QuestionTypeValue,
  type SolutionSource as SolutionSourceValue,
  type SolutionVerificationStatus as SolutionVerificationStatusValue,
} from '../../../constants/pyq.constants';
import { AdminAuditAction } from '../../shared/constants';
import { writeAdminAuditLog } from '../../admin/services/audit.service';
import { ApiError } from '../../../utils/ApiError';
import { isValidObjectId } from '../../../utils/mongo';
import { Question } from '../models/question.model';
import { QuestionSolution } from '../models/question-solution.model';
import { QuestionVersion } from '../models/question-version.model';
import {
  assertSameExamContext,
  requireChapter,
  requireSubject,
  requireTopic,
} from '../utils/academic-guards';
import { assertQuestionReadyForApproval } from '../utils/question-validation';
import {
  serializeQuestionAdmin,
  serializeQuestionVersion,
  serializeSolutionAdmin,
} from '../utils/serializers';
import { parseAnswerConfiguration } from '../validators/answer-schemas';
import type {
  CreateQuestionInput,
  ListQuestionsQuery,
  RejectQuestionInput,
  UpdateQuestionInput,
  UpsertSolutionInput,
} from '../validators/admin-question.validators';

type AuditCtx = { adminId: string; ipAddress?: string; userAgent?: string };

const LOCKED_STATUSES = new Set<string>([
  QuestionStatus.PUBLISHED,
  QuestionStatus.APPROVED,
]);

export async function createQuestion(params: AuditCtx & { input: CreateQuestionInput }) {
  const input = params.input;
  await requireSubject(input.subjectId, input.examId ?? undefined);

  if (input.examId) {
    await assertSameExamContext({
      examId: input.examId,
      subjectId: input.subjectId,
      academicLevelId: input.academicLevelId,
      syllabusId: input.syllabusId ?? undefined,
    });
  }
  if (input.chapterId) await requireChapter(input.chapterId);
  for (const topicId of input.topicIds ?? []) {
    await requireTopic(topicId);
  }

  let answerConfiguration = input.answerConfiguration;
  if (answerConfiguration) {
    try {
      answerConfiguration = parseAnswerConfiguration(input.questionType, answerConfiguration);
    } catch (err) {
      throw ApiError.badRequest(
        err instanceof Error ? err.message : 'Invalid answer configuration',
        [{ field: 'answerConfiguration', message: err instanceof Error ? err.message : 'Invalid' }]
      );
    }
  }

  const question = await Question.create({
    examId: input.examId || undefined,
    academicLevelId: input.academicLevelId || undefined,
    syllabusId: input.syllabusId || undefined,
    subjectId: input.subjectId,
    chapterId: input.chapterId || undefined,
    topicIds: input.topicIds ?? [],
    paperId: input.paperId || undefined,
    sectionId: input.sectionId || undefined,
    questionNumber: input.questionNumber,
    source: {
      type: input.source.type as QuestionSourceTypeValue,
      official: input.source.official,
    },
    questionType: input.questionType as QuestionTypeValue,
    content: input.content as never,
    options: (input.options ?? []) as never,
    answerConfiguration,
    marks: input.marks,
    negativeMarks: input.negativeMarks,
    difficulty: input.difficulty as QuestionDifficultyValue,
    estimatedTimeSeconds: input.estimatedTimeSeconds,
    tags: input.tags ?? [],
    cognitiveLevel: input.cognitiveLevel,
    status: QuestionStatus.DRAFT,
    currentVersion: 1,
    createdBy: params.adminId,
  });

  await createVersionSnapshot({
    question,
    version: 1,
    changedBy: params.adminId,
    changeReason: input.changeReason ?? 'Initial draft',
  });

  await writeAdminAuditLog({
    adminId: params.adminId,
    action: AdminAuditAction.QUESTION_CREATE,
    resourceType: 'Question',
    resourceId: question._id,
    changes: {
      after: {
        questionType: question.questionType,
        subjectId: input.subjectId,
        status: question.status,
      },
    },
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
  });

  const saved = await Question.findById(question._id).select('+answerConfiguration').lean();
  return serializeQuestionAdmin(saved!, { includeAnswerKey: true });
}

export async function listQuestions(query: ListQuestionsQuery) {
  const filter: Record<string, unknown> = {};
  if (query.examId) filter.examId = query.examId;
  if (query.subjectId) filter.subjectId = query.subjectId;
  if (query.chapterId) filter.chapterId = query.chapterId;
  if (query.topicId) filter.topicIds = query.topicId;
  if (query.paperId) filter.paperId = query.paperId;
  if (query.status) filter.status = query.status;
  if (query.questionType) filter.questionType = query.questionType;
  if (query.difficulty) filter.difficulty = query.difficulty;
  if (query.sourceType) filter['source.type'] = query.sourceType;
  if (query.search) {
    filter['content.text'] = { $regex: query.search, $options: 'i' };
  }

  const skip = (query.page - 1) * query.limit;
  const [items, total] = await Promise.all([
    Question.find(filter).sort({ updatedAt: -1 }).skip(skip).limit(query.limit).lean(),
    Question.countDocuments(filter),
  ]);

  return {
    // List responses never include answer keys
    items: items.map((q) => serializeQuestionAdmin(q)),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

export async function getQuestion(questionId: string, options?: { includeAnswerKey?: boolean }) {
  if (!isValidObjectId(questionId)) throw ApiError.badRequest('Invalid question id');
  let qQuery = Question.findById(questionId);
  if (options?.includeAnswerKey) qQuery = qQuery.select('+answerConfiguration');
  const q = await qQuery.lean();
  if (!q) throw ApiError.notFound('Question not found');

  let solutionQuery = QuestionSolution.findOne({
    questionId: q._id,
    questionVersion: q.currentVersion ?? 1,
  });
  if (options?.includeAnswerKey) solutionQuery = solutionQuery.select('+correctAnswer');
  const solution = await solutionQuery.lean();

  return {
    ...serializeQuestionAdmin(q, { includeAnswerKey: options?.includeAnswerKey }),
    solution: solution
      ? options?.includeAnswerKey
        ? serializeSolutionAdmin(solution)
        : {
            id: solution._id.toString(),
            questionVersion: solution.questionVersion,
            verificationStatus: solution.verificationStatus,
            source: solution.source,
            summary: solution.summary ?? null,
            hasCorrectAnswer: true,
          }
      : null,
  };
}

export async function updateQuestion(
  params: AuditCtx & { questionId: string; input: UpdateQuestionInput }
) {
  if (!isValidObjectId(params.questionId)) throw ApiError.badRequest('Invalid question id');
  const question = await Question.findById(params.questionId).select('+answerConfiguration');
  if (!question) throw ApiError.notFound('Question not found');

  const wasLocked = LOCKED_STATUSES.has(question.status);
  if (question.status === QuestionStatus.ARCHIVED) {
    throw ApiError.badRequest('Archived questions cannot be edited');
  }

  const input = params.input;
  if (input.subjectId) {
    await requireSubject(input.subjectId, input.examId ?? question.examId?.toString());
    question.subjectId = input.subjectId as never;
  }
  if (input.examId !== undefined) question.examId = (input.examId || undefined) as never;
  if (input.academicLevelId !== undefined) {
    question.academicLevelId = (input.academicLevelId || undefined) as never;
  }
  if (input.syllabusId !== undefined) {
    question.syllabusId = (input.syllabusId || undefined) as never;
  }
  if (input.chapterId !== undefined) {
    if (input.chapterId) await requireChapter(input.chapterId);
    question.chapterId = (input.chapterId || undefined) as never;
  }
  if (input.topicIds !== undefined) {
    for (const topicId of input.topicIds) await requireTopic(topicId);
    question.topicIds = input.topicIds as never;
  }
  if (input.paperId !== undefined) question.paperId = (input.paperId || undefined) as never;
  if (input.sectionId !== undefined) {
    question.sectionId = (input.sectionId || undefined) as never;
  }
  if (input.questionNumber !== undefined) question.questionNumber = input.questionNumber;
  if (input.source !== undefined) {
    question.source = {
      type: input.source.type as QuestionSourceTypeValue,
      official: input.source.official,
    };
  }
  if (input.questionType !== undefined) {
    question.questionType = input.questionType as QuestionTypeValue;
  }
  if (input.content !== undefined) question.content = input.content as never;
  if (input.options !== undefined) question.options = input.options as never;
  if (input.answerConfiguration !== undefined) {
    try {
      question.answerConfiguration = parseAnswerConfiguration(
        question.questionType,
        input.answerConfiguration
      );
    } catch (err) {
      throw ApiError.badRequest(
        err instanceof Error ? err.message : 'Invalid answer configuration'
      );
    }
  }
  if (input.marks !== undefined) question.marks = input.marks;
  if (input.negativeMarks !== undefined) question.negativeMarks = input.negativeMarks;
  if (input.difficulty !== undefined) {
    question.difficulty = input.difficulty as QuestionDifficultyValue;
  }
  if (input.estimatedTimeSeconds !== undefined) {
    question.estimatedTimeSeconds = input.estimatedTimeSeconds;
  }
  if (input.tags !== undefined) question.tags = input.tags;
  if (input.cognitiveLevel !== undefined) question.cognitiveLevel = input.cognitiveLevel;

  if (wasLocked) {
    // Editing an approved/published question creates a new draft version
    const nextVersion = (question.currentVersion ?? 1) + 1;
    question.currentVersion = nextVersion;
    question.status = QuestionStatus.DRAFT;
    question.publishedAt = undefined;
    question.approvedBy = undefined;
    question.rejectionReason = undefined;
    question.updatedBy = params.adminId as never;
    await question.save();

    await createVersionSnapshot({
      question,
      version: nextVersion,
      changedBy: params.adminId,
      changeReason: input.changeReason ?? 'Edited after approval/publish',
    });
  } else {
    if (question.status === QuestionStatus.REJECTED) {
      question.status = QuestionStatus.DRAFT;
      question.rejectionReason = undefined;
    }
    question.updatedBy = params.adminId as never;
    await question.save();

    await QuestionVersion.findOneAndUpdate(
      { questionId: question._id, version: question.currentVersion ?? 1 },
      {
        $set: {
          content: question.content,
          options: question.options,
          answerConfiguration: question.answerConfiguration,
          marks: question.marks,
          negativeMarks: question.negativeMarks,
          difficulty: question.difficulty,
          questionType: question.questionType,
          source: question.source,
          topicIds: question.topicIds,
          chapterId: question.chapterId,
          statusAtVersion: question.status,
          changeReason: input.changeReason ?? 'Draft update',
          changedBy: params.adminId,
        },
      },
      { upsert: true }
    );
  }

  await writeAdminAuditLog({
    adminId: params.adminId,
    action: AdminAuditAction.QUESTION_UPDATE,
    resourceType: 'Question',
    resourceId: question._id,
    changes: {
      after: {
        status: question.status,
        currentVersion: question.currentVersion,
        changeReason: input.changeReason ?? null,
      },
    },
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
  });

  const saved = await Question.findById(question._id).select('+answerConfiguration').lean();
  return serializeQuestionAdmin(saved!, { includeAnswerKey: true });
}

export async function submitQuestionReview(params: AuditCtx & { questionId: string }) {
  const question = await loadQuestionDoc(params.questionId);
  if (
    question.status !== QuestionStatus.DRAFT &&
    question.status !== QuestionStatus.REJECTED
  ) {
    throw ApiError.badRequest(`Cannot submit review from status ${question.status}`);
  }
  // Soft validation — warn via full check
  const lean = await Question.findById(question._id).select('+answerConfiguration').lean();
  await assertQuestionReadyForApproval(lean!);

  question.status = QuestionStatus.UNDER_REVIEW;
  question.updatedBy = params.adminId as never;
  await question.save();

  await writeAdminAuditLog({
    adminId: params.adminId,
    action: AdminAuditAction.QUESTION_UPDATE,
    resourceType: 'Question',
    resourceId: question._id,
    changes: { after: { status: question.status } },
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
  });

  return serializeQuestionAdmin(question.toObject());
}

export async function approveQuestion(params: AuditCtx & { questionId: string }) {
  const question = await loadQuestionDoc(params.questionId, true);
  if (question.status !== QuestionStatus.UNDER_REVIEW) {
    throw ApiError.badRequest('Only questions under review can be approved');
  }
  await assertQuestionReadyForApproval(question.toObject());

  question.status = QuestionStatus.APPROVED;
  question.approvedBy = params.adminId as never;
  question.rejectionReason = undefined;
  question.updatedBy = params.adminId as never;
  await question.save();

  await writeAdminAuditLog({
    adminId: params.adminId,
    action: AdminAuditAction.QUESTION_APPROVE,
    resourceType: 'Question',
    resourceId: question._id,
    changes: { after: { status: question.status } },
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
  });

  return serializeQuestionAdmin(question.toObject(), { includeAnswerKey: true });
}

export async function rejectQuestion(
  params: AuditCtx & { questionId: string; input: RejectQuestionInput }
) {
  const question = await loadQuestionDoc(params.questionId);
  if (question.status !== QuestionStatus.UNDER_REVIEW) {
    throw ApiError.badRequest('Only questions under review can be rejected');
  }
  question.status = QuestionStatus.REJECTED;
  question.rejectionReason = params.input.reason;
  question.updatedBy = params.adminId as never;
  await question.save();

  await writeAdminAuditLog({
    adminId: params.adminId,
    action: AdminAuditAction.QUESTION_REJECT,
    resourceType: 'Question',
    resourceId: question._id,
    changes: { after: { status: question.status, reason: params.input.reason } },
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
  });

  return serializeQuestionAdmin(question.toObject());
}

export async function publishQuestion(params: AuditCtx & { questionId: string }) {
  const question = await loadQuestionDoc(params.questionId, true);
  if (
    question.status !== QuestionStatus.APPROVED &&
    question.status !== QuestionStatus.UNDER_REVIEW
  ) {
    throw ApiError.badRequest('Question must be approved before publish');
  }
  await assertQuestionReadyForApproval(question.toObject());

  question.status = QuestionStatus.PUBLISHED;
  question.publishedAt = new Date();
  question.approvedBy = (question.approvedBy ?? params.adminId) as never;
  question.updatedBy = params.adminId as never;
  await question.save();

  await QuestionVersion.findOneAndUpdate(
    { questionId: question._id, version: question.currentVersion ?? 1 },
    { $set: { statusAtVersion: QuestionStatus.PUBLISHED } }
  );

  await writeAdminAuditLog({
    adminId: params.adminId,
    action: AdminAuditAction.QUESTION_PUBLISH,
    resourceType: 'Question',
    resourceId: question._id,
    changes: { after: { status: question.status, publishedAt: question.publishedAt } },
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
  });

  return serializeQuestionAdmin(question.toObject(), { includeAnswerKey: true });
}

export async function archiveQuestion(params: AuditCtx & { questionId: string }) {
  const question = await loadQuestionDoc(params.questionId);
  question.status = QuestionStatus.ARCHIVED;
  question.updatedBy = params.adminId as never;
  await question.save();

  await writeAdminAuditLog({
    adminId: params.adminId,
    action: AdminAuditAction.QUESTION_ARCHIVE,
    resourceType: 'Question',
    resourceId: question._id,
    changes: { after: { status: question.status } },
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
  });

  return serializeQuestionAdmin(question.toObject());
}

export async function listQuestionVersions(questionId: string) {
  if (!isValidObjectId(questionId)) throw ApiError.badRequest('Invalid question id');
  const exists = await Question.exists({ _id: questionId });
  if (!exists) throw ApiError.notFound('Question not found');

  const versions = await QuestionVersion.find({ questionId })
    .sort({ version: -1 })
    .lean();
  return { items: versions.map((v) => serializeQuestionVersion(v)) };
}

export async function upsertSolution(
  params: AuditCtx & { questionId: string; input: UpsertSolutionInput }
) {
  const question = await loadQuestionDoc(params.questionId);
  const version = question.currentVersion ?? 1;

  let correctAnswer;
  try {
    correctAnswer = parseAnswerConfiguration(question.questionType, params.input.correctAnswer);
  } catch (err) {
    throw ApiError.badRequest(
      err instanceof Error ? err.message : 'Invalid correct answer'
    );
  }

  if (
    params.input.source === SolutionSource.AI_GENERATED &&
    params.input.verificationStatus === SolutionVerificationStatus.VERIFIED
  ) {
    throw ApiError.badRequest(
      'AI-generated solutions cannot be marked VERIFIED without the review workflow'
    );
  }

  const verificationStatus = (params.input.verificationStatus ??
    (params.input.source === SolutionSource.AI_GENERATED
      ? SolutionVerificationStatus.AI_DRAFT
      : SolutionVerificationStatus.PENDING)) as SolutionVerificationStatusValue;

  const solution = await QuestionSolution.findOneAndUpdate(
    { questionId: question._id, questionVersion: version },
    {
      $set: {
        correctAnswer,
        explanation: params.input.explanation,
        summary: params.input.summary,
        steps: params.input.steps ?? [],
        alternativeMethods: params.input.alternativeMethods ?? [],
        hints: params.input.hints ?? [],
        verificationStatus,
        source: params.input.source as SolutionSourceValue,
        updatedBy: params.adminId,
      },
      $setOnInsert: {
        questionId: question._id,
        questionVersion: version,
        createdBy: params.adminId,
      },
    },
    { upsert: true, returnDocument: 'after' }
  )
    .select('+correctAnswer')
    .lean();

  // Keep question answerConfiguration in sync with solution key
  question.answerConfiguration = correctAnswer;
  question.updatedBy = params.adminId as never;
  await question.save();

  await QuestionVersion.findOneAndUpdate(
    { questionId: question._id, version },
    { $set: { solutionId: solution!._id, answerConfiguration: correctAnswer } }
  );

  await writeAdminAuditLog({
    adminId: params.adminId,
    action: AdminAuditAction.QUESTION_SOLUTION_UPDATE,
    resourceType: 'QuestionSolution',
    resourceId: solution!._id,
    changes: {
      after: {
        questionId: params.questionId,
        questionVersion: version,
        verificationStatus,
      },
    },
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
  });

  return serializeSolutionAdmin(solution!);
}

export async function previewQuestion(questionId: string) {
  return getQuestion(questionId, { includeAnswerKey: true });
}

async function loadQuestionDoc(questionId: string, withAnswer = false) {
  if (!isValidObjectId(questionId)) throw ApiError.badRequest('Invalid question id');
  let query = Question.findById(questionId);
  if (withAnswer) query = query.select('+answerConfiguration');
  const question = await query;
  if (!question) throw ApiError.notFound('Question not found');
  return question;
}

async function createVersionSnapshot(params: {
  question: InstanceType<typeof Question>;
  version: number;
  changedBy: string;
  changeReason: string;
}) {
  const q = params.question;
  await QuestionVersion.findOneAndUpdate(
    { questionId: q._id, version: params.version },
    {
      $set: {
        questionId: q._id,
        version: params.version,
        examId: q.examId,
        academicLevelId: q.academicLevelId,
        syllabusId: q.syllabusId,
        subjectId: q.subjectId,
        chapterId: q.chapterId,
        topicIds: q.topicIds,
        paperId: q.paperId,
        sectionId: q.sectionId,
        questionNumber: q.questionNumber,
        source: q.source,
        questionType: q.questionType,
        content: q.content,
        options: q.options,
        answerConfiguration: q.answerConfiguration,
        marks: q.marks,
        negativeMarks: q.negativeMarks,
        difficulty: q.difficulty,
        estimatedTimeSeconds: q.estimatedTimeSeconds,
        tags: q.tags,
        cognitiveLevel: q.cognitiveLevel,
        statusAtVersion: q.status,
        changeReason: params.changeReason,
        changedBy: params.changedBy,
      },
    },
    { upsert: true }
  );
}
