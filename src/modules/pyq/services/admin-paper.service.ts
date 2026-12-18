import {
  QuestionPaperSource,
  QuestionPaperStatus,
  type QuestionPaperSource as QuestionPaperSourceValue,
} from '../../../constants/pyq.constants';
import { AdminAuditAction } from '../../shared/constants';
import { writeAdminAuditLog } from '../../admin/services/audit.service';
import { ApiError } from '../../../utils/ApiError';
import { isDuplicateKeyError, isValidObjectId } from '../../../utils/mongo';
import { QuestionPaper } from '../models/question-paper.model';
import { QuestionSection } from '../models/question-section.model';
import { Question } from '../models/question.model';
import { assertSameExamContext, requireSubject } from '../utils/academic-guards';
import { serializePaper, serializeSection } from '../utils/serializers';
import type {
  CreatePaperInput,
  CreateSectionInput,
  ListPapersQuery,
  UpdatePaperInput,
  UpdateSectionInput,
} from '../validators/admin-paper.validators';

type AuditCtx = { adminId: string; ipAddress?: string; userAgent?: string };

const EDITABLE_PAPER_STATUSES = new Set<string>([
  QuestionPaperStatus.DRAFT,
  QuestionPaperStatus.UNDER_REVIEW,
  QuestionPaperStatus.IMPORTING,
]);

export async function createPaper(params: AuditCtx & { input: CreatePaperInput }) {
  const input = params.input;
  await assertSameExamContext({
    examId: input.examId,
    subjectId: input.subjectId,
    academicLevelId: input.academicLevelId,
    syllabusId: input.syllabusId ?? undefined,
  });

  const paper = await QuestionPaper.create({
    examId: input.examId,
    academicLevelId: input.academicLevelId || undefined,
    syllabusId: input.syllabusId || undefined,
    subjectId: input.subjectId,
    title: input.title,
    description: input.description,
    year: input.year,
    examDate: input.examDate,
    paperCode: input.paperCode,
    setCode: input.setCode,
    shift: input.shift,
    language: input.language,
    totalMarks: input.totalMarks,
    durationMinutes: input.durationMinutes,
    instructions: input.instructions,
    source: (input.source ?? QuestionPaperSource.ADMIN_CREATED) as QuestionPaperSourceValue,
    sourceReference: input.sourceReference,
    sourceDocumentStorageKey: input.sourceDocumentStorageKey,
    status: QuestionPaperStatus.DRAFT,
    createdBy: params.adminId,
  });

  await writeAdminAuditLog({
    adminId: params.adminId,
    action: AdminAuditAction.QUESTION_PAPER_CREATE,
    resourceType: 'QuestionPaper',
    resourceId: paper._id,
    changes: { after: { title: paper.title, examId: input.examId, subjectId: input.subjectId } },
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
  });

  return serializePaper(paper.toObject());
}

export async function listPapers(query: ListPapersQuery) {
  const filter: Record<string, unknown> = {};
  if (query.examId) {
    if (!isValidObjectId(query.examId)) throw ApiError.badRequest('Invalid examId');
    filter.examId = query.examId;
  }
  if (query.subjectId) {
    if (!isValidObjectId(query.subjectId)) throw ApiError.badRequest('Invalid subjectId');
    filter.subjectId = query.subjectId;
  }
  if (query.year != null) filter.year = query.year;
  if (query.status) filter.status = query.status;
  if (query.search) {
    filter.$or = [
      { title: { $regex: query.search, $options: 'i' } },
      { paperCode: { $regex: query.search, $options: 'i' } },
      { setCode: { $regex: query.search, $options: 'i' } },
    ];
  }

  const skip = (query.page - 1) * query.limit;
  const [items, total] = await Promise.all([
    QuestionPaper.find(filter).sort({ year: -1, createdAt: -1 }).skip(skip).limit(query.limit).lean(),
    QuestionPaper.countDocuments(filter),
  ]);

  return {
    items: items.map(serializePaper),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

export async function getPaper(paperId: string) {
  if (!isValidObjectId(paperId)) throw ApiError.badRequest('Invalid paper id');
  const paper = await QuestionPaper.findById(paperId).lean();
  if (!paper) throw ApiError.notFound('Question paper not found');
  const sections = await QuestionSection.find({ paperId })
    .sort({ displayOrder: 1 })
    .lean();
  return {
    ...serializePaper(paper),
    sections: sections.map(serializeSection),
  };
}

export async function updatePaper(
  params: AuditCtx & { paperId: string; input: UpdatePaperInput }
) {
  if (!isValidObjectId(params.paperId)) throw ApiError.badRequest('Invalid paper id');
  const paper = await QuestionPaper.findById(params.paperId);
  if (!paper) throw ApiError.notFound('Question paper not found');
  if (
    paper.status === QuestionPaperStatus.PUBLISHED ||
    paper.status === QuestionPaperStatus.ARCHIVED
  ) {
    throw ApiError.badRequest('Published or archived papers cannot be edited; create a new paper');
  }

  const input = params.input;
  if (input.subjectId) {
    await requireSubject(input.subjectId, paper.examId?.toString());
    paper.subjectId = input.subjectId as never;
  }
  if (input.academicLevelId !== undefined) {
    paper.academicLevelId = (input.academicLevelId || undefined) as never;
  }
  if (input.syllabusId !== undefined) {
    paper.syllabusId = (input.syllabusId || undefined) as never;
  }
  if (input.title !== undefined) paper.title = input.title;
  if (input.description !== undefined) paper.description = input.description;
  if (input.year !== undefined) paper.year = input.year;
  if (input.examDate !== undefined) paper.examDate = input.examDate;
  if (input.paperCode !== undefined) paper.paperCode = input.paperCode;
  if (input.setCode !== undefined) paper.setCode = input.setCode;
  if (input.shift !== undefined) paper.shift = input.shift;
  if (input.language !== undefined) paper.language = input.language;
  if (input.totalMarks !== undefined) paper.totalMarks = input.totalMarks;
  if (input.durationMinutes !== undefined) paper.durationMinutes = input.durationMinutes;
  if (input.instructions !== undefined) paper.instructions = input.instructions;
  if (input.source !== undefined) paper.source = input.source as typeof paper.source;
  if (input.sourceReference !== undefined) paper.sourceReference = input.sourceReference;
  if (input.sourceDocumentStorageKey !== undefined) {
    paper.sourceDocumentStorageKey = input.sourceDocumentStorageKey;
  }
  paper.updatedBy = params.adminId as never;
  await paper.save();

  await writeAdminAuditLog({
    adminId: params.adminId,
    action: AdminAuditAction.QUESTION_PAPER_UPDATE,
    resourceType: 'QuestionPaper',
    resourceId: paper._id,
    changes: { after: { title: paper.title, status: paper.status } },
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
  });

  return serializePaper(paper.toObject());
}

export async function createSection(
  params: AuditCtx & { paperId: string; input: CreateSectionInput }
) {
  if (!isValidObjectId(params.paperId)) throw ApiError.badRequest('Invalid paper id');
  const paper = await QuestionPaper.findById(params.paperId);
  if (!paper) throw ApiError.notFound('Question paper not found');
  if (!EDITABLE_PAPER_STATUSES.has(paper.status)) {
    throw ApiError.badRequest('Sections can only be edited while paper is draft/under review');
  }

  if (params.input.questionIds.length) {
    await assertQuestionsBelongToPaperContext(params.input.questionIds, paper);
  }

  try {
    const section = await QuestionSection.create({
      paperId: paper._id,
      title: params.input.title,
      sectionCode: params.input.sectionCode,
      instructions: params.input.instructions,
      displayOrder: params.input.displayOrder,
      marksPerQuestion: params.input.marksPerQuestion,
      negativeMarks: params.input.negativeMarks,
      questionIds: params.input.questionIds,
    });

    paper.sectionIds = [...(paper.sectionIds ?? []), section._id];
    if (params.input.questionIds.length) {
      const merged = new Set([
        ...(paper.questionIds ?? []).map((id) => id.toString()),
        ...params.input.questionIds,
      ]);
      paper.questionIds = [...merged] as never;
    }
    paper.updatedBy = params.adminId as never;
    await paper.save();

    await writeAdminAuditLog({
      adminId: params.adminId,
      action: AdminAuditAction.QUESTION_PAPER_UPDATE,
      resourceType: 'QuestionSection',
      resourceId: section._id,
      changes: { after: { paperId: paper._id.toString(), title: section.title } },
      ipAddress: params.ipAddress,
      userAgent: params.userAgent,
    });

    return serializeSection(section.toObject());
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw ApiError.conflict('Section code already exists on this paper');
    }
    throw error;
  }
}

export async function updateSection(
  params: AuditCtx & { paperId: string; sectionId: string; input: UpdateSectionInput }
) {
  if (!isValidObjectId(params.paperId) || !isValidObjectId(params.sectionId)) {
    throw ApiError.badRequest('Invalid paper or section id');
  }
  const paper = await QuestionPaper.findById(params.paperId);
  if (!paper) throw ApiError.notFound('Question paper not found');
  if (!EDITABLE_PAPER_STATUSES.has(paper.status)) {
    throw ApiError.badRequest('Sections can only be edited while paper is draft/under review');
  }

  const section = await QuestionSection.findOne({ _id: params.sectionId, paperId: paper._id });
  if (!section) throw ApiError.notFound('Section not found');

  const input = params.input;
  if (input.questionIds) {
    await assertQuestionsBelongToPaperContext(input.questionIds, paper);
    section.questionIds = input.questionIds as never;
  }
  if (input.title !== undefined) section.title = input.title;
  if (input.sectionCode !== undefined) section.sectionCode = input.sectionCode;
  if (input.instructions !== undefined) section.instructions = input.instructions;
  if (input.displayOrder !== undefined) section.displayOrder = input.displayOrder;
  if (input.marksPerQuestion !== undefined) section.marksPerQuestion = input.marksPerQuestion;
  if (input.negativeMarks !== undefined) section.negativeMarks = input.negativeMarks;

  try {
    await section.save();
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw ApiError.conflict('Section code already exists on this paper');
    }
    throw error;
  }

  // Rebuild paper.questionIds from all sections
  const sections = await QuestionSection.find({ paperId: paper._id }).lean();
  const ordered = sections.flatMap((s) => (s.questionIds ?? []).map((id) => id.toString()));
  paper.questionIds = [...new Set(ordered)] as never;
  paper.updatedBy = params.adminId as never;
  await paper.save();

  await writeAdminAuditLog({
    adminId: params.adminId,
    action: AdminAuditAction.QUESTION_PAPER_UPDATE,
    resourceType: 'QuestionSection',
    resourceId: section._id,
    changes: { after: { title: section.title, questionCount: section.questionIds.length } },
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
  });

  return serializeSection(section.toObject());
}

export async function submitPaperReview(params: AuditCtx & { paperId: string }) {
  return transitionPaper({
    ...params,
    to: QuestionPaperStatus.UNDER_REVIEW,
    allowedFrom: [QuestionPaperStatus.DRAFT, QuestionPaperStatus.IMPORTING],
    auditAction: AdminAuditAction.QUESTION_PAPER_UPDATE,
  });
}

export async function approvePaper(params: AuditCtx & { paperId: string }) {
  const paper = await transitionPaper({
    ...params,
    to: QuestionPaperStatus.APPROVED,
    allowedFrom: [QuestionPaperStatus.UNDER_REVIEW],
    auditAction: AdminAuditAction.QUESTION_PAPER_UPDATE,
  });
  await QuestionPaper.updateOne(
    { _id: params.paperId },
    { $set: { approvedBy: params.adminId } }
  );
  return { ...paper, approvedBy: params.adminId };
}

export async function publishPaper(params: AuditCtx & { paperId: string }) {
  if (!isValidObjectId(params.paperId)) throw ApiError.badRequest('Invalid paper id');
  const paper = await QuestionPaper.findById(params.paperId);
  if (!paper) throw ApiError.notFound('Question paper not found');
  if (
    paper.status !== QuestionPaperStatus.APPROVED &&
    paper.status !== QuestionPaperStatus.UNDER_REVIEW
  ) {
    throw ApiError.badRequest('Paper must be approved (or under review) before publish');
  }

  const sections = await QuestionSection.find({ paperId: paper._id }).lean();
  if (!sections.length) {
    throw ApiError.badRequest('Paper must have at least one section before publish');
  }
  const questionIds = sections.flatMap((s) => s.questionIds ?? []);
  if (!questionIds.length) {
    throw ApiError.badRequest('Paper must include at least one question before publish');
  }

  paper.status = QuestionPaperStatus.PUBLISHED;
  paper.publishedAt = new Date();
  paper.approvedBy = (paper.approvedBy ?? params.adminId) as never;
  paper.updatedBy = params.adminId as never;
  await paper.save();

  await writeAdminAuditLog({
    adminId: params.adminId,
    action: AdminAuditAction.QUESTION_PAPER_PUBLISH,
    resourceType: 'QuestionPaper',
    resourceId: paper._id,
    changes: { after: { status: paper.status, publishedAt: paper.publishedAt } },
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
  });

  return serializePaper(paper.toObject());
}

async function transitionPaper(params: AuditCtx & {
  paperId: string;
  to: typeof QuestionPaperStatus[keyof typeof QuestionPaperStatus];
  allowedFrom: string[];
  auditAction: typeof AdminAuditAction[keyof typeof AdminAuditAction];
}) {
  if (!isValidObjectId(params.paperId)) throw ApiError.badRequest('Invalid paper id');
  const paper = await QuestionPaper.findById(params.paperId);
  if (!paper) throw ApiError.notFound('Question paper not found');
  if (!params.allowedFrom.includes(paper.status)) {
    throw ApiError.badRequest(
      `Cannot move paper from ${paper.status} to ${params.to}`
    );
  }
  paper.status = params.to as typeof paper.status;
  paper.updatedBy = params.adminId as never;
  await paper.save();

  await writeAdminAuditLog({
    adminId: params.adminId,
    action: params.auditAction,
    resourceType: 'QuestionPaper',
    resourceId: paper._id,
    changes: { after: { status: paper.status } },
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
  });

  return serializePaper(paper.toObject());
}

async function assertQuestionsBelongToPaperContext(
  questionIds: string[],
  paper: { examId?: { toString(): string }; subjectId?: { toString(): string } }
) {
  for (const id of questionIds) {
    if (!isValidObjectId(id)) throw ApiError.badRequest(`Invalid question id: ${id}`);
  }
  const questions = await Question.find({ _id: { $in: questionIds } })
    .select('examId subjectId')
    .lean();
  if (questions.length !== questionIds.length) {
    throw ApiError.badRequest('One or more questions were not found');
  }
  for (const q of questions) {
    if (paper.subjectId && q.subjectId.toString() !== paper.subjectId.toString()) {
      throw ApiError.badRequest('All section questions must belong to the paper subject');
    }
    if (paper.examId && q.examId && q.examId.toString() !== paper.examId.toString()) {
      throw ApiError.badRequest('All section questions must belong to the paper exam');
    }
  }
}
