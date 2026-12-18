import { randomUUID } from 'node:crypto';
import { Types } from 'mongoose';
import { getEnv } from '../../../config/env';
import {
  AcademicEntityStatus,
  EducationCategoryName,
  QuestionPaperSource,
  QuestionPaperStatus,
} from '../../../constants/pyq.constants';
import { buildPyqPaperPdfKey, getObjectStorage } from '../../../infrastructure/storage';
import { ApiError } from '../../../utils/ApiError';
import { isValidObjectId } from '../../../utils/mongo';
import { AdminAuditAction } from '../../shared/constants';
import { writeAdminAuditLog } from '../../admin/services/audit.service';
import { UserProfile } from '../../users/models/user-profile.model';
import {
  AcademicLevel,
  AcademicSession,
  EducationCategory,
  ExamAuthority,
  Institution,
  Program,
  PyqSubject,
  QuestionPaper,
  type IQuestionPaper,
} from '../models';
import { ensureDefaultEducationCategories } from '../migrations/migrate-pyq-v2';

type AdminCtx = {
  adminId: string;
  ipAddress?: string;
  userAgent?: string;
};

type UploadedPdfInput = {
  buffer: Buffer;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
};

function assertObjectId(id: string, field: string) {
  if (!isValidObjectId(id)) throw ApiError.badRequest(`Invalid ${field}`);
}

function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Validates uploaded PDF strictly by size, MIME type, and actual `%PDF-` signature bytes.
 */
export function validatePdfUpload(file: UploadedPdfInput | undefined): UploadedPdfInput {
  if (!file || !file.buffer || file.buffer.length === 0) {
    throw ApiError.badRequest('PDF file is required');
  }
  const env = getEnv();
  if (file.sizeBytes > env.MAX_PDF_BYTES || file.buffer.length > env.MAX_PDF_BYTES) {
    throw ApiError.badRequest(
      `PDF exceeds maximum allowed size of ${Math.round(env.MAX_PDF_BYTES / (1024 * 1024))} MB`
    );
  }
  const mime = (file.mimeType || '').toLowerCase();
  const extOk = file.originalName.toLowerCase().endsWith('.pdf');
  if (mime !== 'application/pdf' && !(mime === 'application/octet-stream' && extOk)) {
    throw ApiError.badRequest('Only PDF files are accepted');
  }
  // Check actual PDF magic header (%PDF-)
  const header = file.buffer.subarray(0, 5).toString('ascii');
  if (header !== '%PDF-') {
    throw ApiError.badRequest('Invalid PDF file signature');
  }
  return file;
}

/**
 * Validates category-specific requirements and cross-entity academic relationships.
 */
async function validateAcademicHierarchy(params: {
  educationCategoryId: string;
  authorityId?: string | null;
  institutionId?: string | null;
  programId?: string | null;
  academicLevelId?: string | null;
  academicSessionId?: string | null;
  subjectId?: string | null;
  paperYear?: number | null;
  examType?: string | null;
}) {
  assertObjectId(params.educationCategoryId, 'educationCategoryId');
  const category = await EducationCategory.findById(params.educationCategoryId).lean();
  if (!category) throw ApiError.badRequest('Education category not found');

  const catName = category.name;

  // Validate referenced docs & ownership chains
  let authority = null;
  if (params.authorityId) {
    assertObjectId(params.authorityId, 'authorityId');
    authority = await ExamAuthority.findById(params.authorityId).lean();
    if (!authority) throw ApiError.badRequest('Exam authority not found');
    if (
      authority.educationCategoryId &&
      authority.educationCategoryId.toString() !== category._id.toString()
    ) {
      throw ApiError.badRequest('Authority does not belong to the selected education category');
    }
  }

  let institution = null;
  if (params.institutionId) {
    assertObjectId(params.institutionId, 'institutionId');
    institution = await Institution.findById(params.institutionId).lean();
    if (!institution) throw ApiError.badRequest('Institution not found');
    if (
      authority &&
      institution.affiliatedAuthorityId &&
      institution.affiliatedAuthorityId.toString() !== authority._id.toString()
    ) {
      throw ApiError.badRequest('Institution is not affiliated with the selected authority');
    }
  }

  let program = null;
  if (params.programId) {
    assertObjectId(params.programId, 'programId');
    program = await Program.findById(params.programId).lean();
    if (!program) throw ApiError.badRequest('Program not found');
    if (program.educationCategoryId.toString() !== category._id.toString()) {
      throw ApiError.badRequest('Program does not belong to the selected education category');
    }
    if (authority && program.authorityId && program.authorityId.toString() !== authority._id.toString()) {
      throw ApiError.badRequest('Program does not belong to the selected authority');
    }
  }

  let level = null;
  if (params.academicLevelId) {
    assertObjectId(params.academicLevelId, 'academicLevelId');
    level = await AcademicLevel.findById(params.academicLevelId).lean();
    if (!level) throw ApiError.badRequest('Academic level not found');
    if (
      level.educationCategoryId &&
      level.educationCategoryId.toString() !== category._id.toString()
    ) {
      throw ApiError.badRequest('Academic level does not belong to the selected category');
    }
    if (program && level.programId && level.programId.toString() !== program._id.toString()) {
      throw ApiError.badRequest('Academic level does not belong to the selected program');
    }
  }

  let session = null;
  if (params.academicSessionId) {
    assertObjectId(params.academicSessionId, 'academicSessionId');
    session = await AcademicSession.findById(params.academicSessionId).lean();
    if (!session) throw ApiError.badRequest('Academic session not found');
    if (session.educationCategoryId.toString() !== category._id.toString()) {
      throw ApiError.badRequest('Academic session does not belong to the selected category');
    }
    if (program && session.programId && session.programId.toString() !== program._id.toString()) {
      throw ApiError.badRequest('Academic session does not belong to the selected program');
    }
  }

  let subject = null;
  if (params.subjectId) {
    assertObjectId(params.subjectId, 'subjectId');
    subject = await PyqSubject.findById(params.subjectId).lean();
    if (!subject) throw ApiError.badRequest('Subject not found');
    if (
      subject.educationCategoryId &&
      subject.educationCategoryId.toString() !== category._id.toString()
    ) {
      throw ApiError.badRequest('Subject does not belong to the selected category');
    }
    if (authority && subject.authorityId && subject.authorityId.toString() !== authority._id.toString()) {
      throw ApiError.badRequest('Subject does not belong to the selected authority');
    }
    if (program && subject.programId && subject.programId.toString() !== program._id.toString()) {
      throw ApiError.badRequest('Subject does not belong to the selected program');
    }
    if (
      level &&
      subject.academicLevelId &&
      subject.academicLevelId.toString() !== level._id.toString()
    ) {
      throw ApiError.badRequest('Subject does not belong to the selected academic level');
    }
  }

  // Strict category-driven field requirements
  if (!params.paperYear) {
    throw ApiError.badRequest('paperYear is required');
  }

  if (catName === EducationCategoryName.SCHOOL) {
    if (!authority) throw ApiError.badRequest('Board / authority is required for school papers');
    if (!level) throw ApiError.badRequest('Class / academic level is required for school papers');
    if (!subject) throw ApiError.badRequest('Subject is required for school papers');
  } else if (catName === EducationCategoryName.COLLEGE) {
    if (!authority) throw ApiError.badRequest('University / authority is required for college papers');
    if (!program) throw ApiError.badRequest('Program / degree is required for college papers');
    if (!level) throw ApiError.badRequest('Semester / year is required for college papers');
    if (!subject) throw ApiError.badRequest('Subject is required for college papers');
    if (params.examType && /internal/i.test(params.examType) && !institution) {
      throw ApiError.badRequest('Institution is required for college internal exams');
    }
  } else if (catName === EducationCategoryName.COMPETITIVE) {
    if (!authority) {
      throw ApiError.badRequest('Exam authority is required for competitive exam papers');
    }
    if (institution) {
      throw ApiError.badRequest('Competitive exam papers cannot be restricted to a school/college');
    }
  } else if (catName === EducationCategoryName.PROFESSIONAL) {
    if (!authority) {
      throw ApiError.badRequest('Authority / council is required for professional papers');
    }
  }

  return { category, authority, institution, program, level, session, subject };
}

/**
 * Batch-hydrates paper list with human-readable labels in a constant number of queries (no N+1).
 */
async function hydratePapers(
  papers: Array<IQuestionPaper & { _id: Types.ObjectId }>,
  options: { viewerMode?: boolean } = {}
) {
  if (papers.length === 0) return [];

  const uniqIds = (getter: (p: IQuestionPaper) => Types.ObjectId | null | undefined) => [
    ...new Set(papers.map(getter).filter(Boolean).map((id) => id!.toString())),
  ];

  const [catIds, authIds, instIds, progIds, lvlIds, sessIds, subIds] = [
    uniqIds((p) => p.educationCategoryId),
    uniqIds((p) => p.authorityId),
    uniqIds((p) => p.institutionId),
    uniqIds((p) => p.programId),
    uniqIds((p) => p.academicLevelId),
    uniqIds((p) => p.academicSessionId),
    uniqIds((p) => p.subjectId),
  ];

  const [cats, auths, insts, progs, lvls, sess, subs] = await Promise.all([
    catIds.length
      ? EducationCategory.find({ _id: { $in: catIds } }).select('name label').lean()
      : [],
    authIds.length
      ? ExamAuthority.find({ _id: { $in: authIds } }).select('name shortName type').lean()
      : [],
    instIds.length
      ? Institution.find({ _id: { $in: instIds } }).select('name shortName institutionType').lean()
      : [],
    progIds.length
      ? Program.find({ _id: { $in: progIds } }).select('name shortName').lean()
      : [],
    lvlIds.length
      ? AcademicLevel.find({ _id: { $in: lvlIds } }).select('name code levelType').lean()
      : [],
    sessIds.length
      ? AcademicSession.find({ _id: { $in: sessIds } }).select('name startYear endYear').lean()
      : [],
    subIds.length
      ? PyqSubject.find({ _id: { $in: subIds } }).select('name code stream').lean()
      : [],
  ]);

  const catMap = new Map(cats.map((d) => [d._id.toString(), d]));
  const authMap = new Map(auths.map((d) => [d._id.toString(), d]));
  const instMap = new Map(insts.map((d) => [d._id.toString(), d]));
  const progMap = new Map(progs.map((d) => [d._id.toString(), d]));
  const lvlMap = new Map(lvls.map((d) => [d._id.toString(), d]));
  const sessMap = new Map(sess.map((d) => [d._id.toString(), d]));
  const subMap = new Map(subs.map((d) => [d._id.toString(), d]));

  return papers.map((p) => {
    const cat = p.educationCategoryId ? catMap.get(p.educationCategoryId.toString()) : undefined;
    const auth = p.authorityId ? authMap.get(p.authorityId.toString()) : undefined;
    const inst = p.institutionId ? instMap.get(p.institutionId.toString()) : undefined;
    const prog = p.programId ? progMap.get(p.programId.toString()) : undefined;
    const lvl = p.academicLevelId ? lvlMap.get(p.academicLevelId.toString()) : undefined;
    const ses = p.academicSessionId ? sessMap.get(p.academicSessionId.toString()) : undefined;
    const sub = p.subjectId ? subMap.get(p.subjectId.toString()) : undefined;

    const base = {
      id: p._id.toString(),
      title: p.title,
      description: p.description ?? null,
      educationCategoryId: p.educationCategoryId?.toString() ?? null,
      category: cat ? { id: cat._id.toString(), name: cat.name, label: cat.label } : null,
      authorityId: p.authorityId?.toString() ?? null,
      authority: auth
        ? { id: auth._id.toString(), name: auth.name, shortName: auth.shortName, type: auth.type }
        : null,
      institutionId: p.institutionId?.toString() ?? null,
      institution: inst
        ? {
            id: inst._id.toString(),
            name: inst.name,
            shortName: inst.shortName ?? null,
            institutionType: inst.institutionType,
          }
        : null,
      programId: p.programId?.toString() ?? null,
      program: prog
        ? { id: prog._id.toString(), name: prog.name, shortName: prog.shortName }
        : null,
      academicLevelId: p.academicLevelId?.toString() ?? null,
      academicLevel: lvl
        ? { id: lvl._id.toString(), name: lvl.name, code: lvl.code, levelType: lvl.levelType }
        : null,
      academicSessionId: p.academicSessionId?.toString() ?? null,
      academicSession: ses
        ? { id: ses._id.toString(), name: ses.name, startYear: ses.startYear, endYear: ses.endYear }
        : null,
      subjectId: p.subjectId?.toString() ?? null,
      subject: sub
        ? { id: sub._id.toString(), name: sub.name, code: sub.code, stream: sub.stream ?? null }
        : null,
      stream: p.stream ?? sub?.stream ?? null,
      paperYear: p.paperYear ?? p.year ?? null,
      examType: p.examType ?? null,
      examSession: p.examSession ?? null,
      examStage: p.examStage ?? null,
      examDate: p.examDate ?? null,
      shift: p.shift ?? null,
      paperCode: p.paperCode ?? null,
      setCode: p.setCode ?? null,
      language: p.language,
      totalMarks: p.totalMarks ?? null,
      durationMinutes: p.durationMinutes ?? null,
      instructions: p.instructions ?? null,
      originalFile: p.originalFile
        ? {
            originalFileName: p.originalFile.originalFileName,
            mimeType: p.originalFile.mimeType,
            fileSize: p.originalFile.fileSize,
            pageCount: p.originalFile.pageCount ?? null,
            ...(options.viewerMode ? {} : { storageProvider: p.originalFile.storageProvider }),
          }
        : null,
      status: p.status,
      publishedAt: p.publishedAt ?? null,
      createdAt: p.createdAt,
      updatedAt: p.updatedAt,
    };

    if (options.viewerMode) {
      return base;
    }

    return {
      ...base,
      needsAdminReview: Boolean(p.needsAdminReview),
      uploadedBy: p.uploadedBy?.toString() ?? p.createdBy.toString(),
      publishedBy: p.publishedBy?.toString() ?? null,
    };
  });
}

// ─── Admin PYQ PDF Upload & Management ──────────────────────────────────────

export async function uploadPyqPaper(params: {
  ctx: AdminCtx;
  canPublish: boolean;
  file: UploadedPdfInput | undefined;
  body: Record<string, unknown>;
}) {
  const pdf = validatePdfUpload(params.file);
  const body = params.body;

  const paperYear = Number(body.paperYear);
  const { subject } = await validateAcademicHierarchy({
    educationCategoryId: String(body.educationCategoryId),
    authorityId: body.authorityId ? String(body.authorityId) : null,
    institutionId: body.institutionId ? String(body.institutionId) : null,
    programId: body.programId ? String(body.programId) : null,
    academicLevelId: body.academicLevelId ? String(body.academicLevelId) : null,
    academicSessionId: body.academicSessionId ? String(body.academicSessionId) : null,
    subjectId: body.subjectId ? String(body.subjectId) : null,
    paperYear,
    examType: body.examType ? String(body.examType) : null,
  });

  const requestedStatus =
    body.status === QuestionPaperStatus.PUBLISHED && params.canPublish
      ? QuestionPaperStatus.PUBLISHED
      : QuestionPaperStatus.DRAFT;

  const storage = getObjectStorage();
  const fileKey = buildPyqPaperPdfKey({
    paperYear,
    uniqueId: randomUUID(),
    filename: pdf.originalName,
  });

  await storage.putObject({
    key: fileKey,
    body: pdf.buffer,
    contentType: 'application/pdf',
  });

  try {
    const paper = await QuestionPaper.create({
      title: String(body.title).trim(),
      description: body.description ? String(body.description) : undefined,
      educationCategoryId: new Types.ObjectId(String(body.educationCategoryId)),
      authorityId: body.authorityId ? new Types.ObjectId(String(body.authorityId)) : undefined,
      institutionId: body.institutionId ? new Types.ObjectId(String(body.institutionId)) : null,
      programId: body.programId ? new Types.ObjectId(String(body.programId)) : undefined,
      academicLevelId: body.academicLevelId
        ? new Types.ObjectId(String(body.academicLevelId))
        : undefined,
      academicSessionId: body.academicSessionId
        ? new Types.ObjectId(String(body.academicSessionId))
        : undefined,
      subjectId: body.subjectId ? new Types.ObjectId(String(body.subjectId)) : undefined,
      stream: body.stream ? String(body.stream) : subject?.stream,
      paperYear,
      year: paperYear,
      examType: body.examType ? String(body.examType) : undefined,
      examSession: body.examSession ? String(body.examSession) : undefined,
      examStage: body.examStage ? String(body.examStage) : undefined,
      examDate: body.examDate ? new Date(String(body.examDate)) : undefined,
      shift: body.shift ? String(body.shift) : undefined,
      paperCode: body.paperCode ? String(body.paperCode) : undefined,
      setCode: body.setCode ? String(body.setCode) : undefined,
      language: body.language ? String(body.language).toLowerCase() : 'en',
      totalMarks: body.totalMarks != null ? Number(body.totalMarks) : undefined,
      durationMinutes: body.durationMinutes != null ? Number(body.durationMinutes) : undefined,
      instructions: body.instructions ? String(body.instructions) : undefined,
      source: QuestionPaperSource.OFFICIAL,
      originalFile: {
        storageProvider: storage.providerName,
        fileKey,
        originalFileName: pdf.originalName,
        mimeType: 'application/pdf',
        fileSize: pdf.buffer.length,
      },
      needsAdminReview: false,
      status: requestedStatus,
      createdBy: new Types.ObjectId(params.ctx.adminId),
      uploadedBy: new Types.ObjectId(params.ctx.adminId),
      ...(requestedStatus === QuestionPaperStatus.PUBLISHED
        ? { publishedBy: new Types.ObjectId(params.ctx.adminId), publishedAt: new Date() }
        : {}),
    });

    await writeAdminAuditLog({
      adminId: params.ctx.adminId,
      action: AdminAuditAction.QUESTION_PAPER_CREATE,
      resourceType: 'QuestionPaper',
      resourceId: paper._id,
      changes: { after: { title: paper.title, paperYear, status: paper.status } },
      ipAddress: params.ctx.ipAddress,
      userAgent: params.ctx.userAgent,
    });

    const [hydrated] = await hydratePapers([paper.toObject()]);
    return hydrated;
  } catch (err) {
    // Clean up orphaned object if DB save fails
    await storage.deleteObject(fileKey).catch(() => undefined);
    throw err;
  }
}

export async function adminListPyqs(query: {
  page: number;
  limit: number;
  search?: string;
  educationCategoryId?: string;
  authorityId?: string;
  institutionId?: string;
  programId?: string;
  academicLevelId?: string;
  academicSessionId?: string;
  subjectId?: string;
  stream?: string;
  paperYear?: number;
  status?: string;
  needsAdminReview?: boolean;
}) {
  const filter: Record<string, unknown> = {};
  if (query.status) filter.status = query.status;
  if (query.needsAdminReview !== undefined) filter.needsAdminReview = query.needsAdminReview;
  if (query.paperYear != null) {
    filter.$or = [{ paperYear: query.paperYear }, { year: query.paperYear }];
  }
  if (query.stream) filter.stream = new RegExp(`^${escapeRegex(query.stream)}$`, 'i');

  const idFields: Array<
    [
      keyof typeof query,
      'educationCategoryId' | 'authorityId' | 'institutionId' | 'programId' | 'academicLevelId' | 'academicSessionId' | 'subjectId'
    ]
  > = [
    ['educationCategoryId', 'educationCategoryId'],
    ['authorityId', 'authorityId'],
    ['institutionId', 'institutionId'],
    ['programId', 'programId'],
    ['academicLevelId', 'academicLevelId'],
    ['academicSessionId', 'academicSessionId'],
    ['subjectId', 'subjectId'],
  ];

  for (const [qk, fk] of idFields) {
    const val = query[qk];
    if (typeof val === 'string') {
      assertObjectId(val, fk);
      filter[fk] = val;
    }
  }

  if (query.search) {
    const rx = new RegExp(escapeRegex(query.search), 'i');
    const searchOr = [
      { title: rx },
      { paperCode: rx },
      { examSession: rx },
      { examStage: rx },
      { 'originalFile.originalFileName': rx },
    ];
    if (filter.$or) {
      filter.$and = [{ $or: filter.$or }, { $or: searchOr }];
      delete filter.$or;
    } else {
      filter.$or = searchOr;
    }
  }

  const skip = (query.page - 1) * query.limit;
  const [docs, total] = await Promise.all([
    QuestionPaper.find(filter)
      .sort({ paperYear: -1, createdAt: -1 })
      .skip(skip)
      .limit(query.limit)
      .lean(),
    QuestionPaper.countDocuments(filter),
  ]);

  const items = await hydratePapers(docs);
  return {
    items,
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

export async function adminGetPyq(id: string) {
  assertObjectId(id, 'id');
  const doc = await QuestionPaper.findById(id).lean();
  if (!doc) throw ApiError.notFound('Question paper not found');
  const [hydrated] = await hydratePapers([doc]);
  return hydrated;
}

export async function adminUpdatePyq(params: {
  ctx: AdminCtx;
  id: string;
  body: Record<string, unknown>;
  file?: UploadedPdfInput;
}) {
  assertObjectId(params.id, 'id');
  const paper = await QuestionPaper.findById(params.id);
  if (!paper) throw ApiError.notFound('Question paper not found');
  if (paper.status === QuestionPaperStatus.ARCHIVED) {
    throw ApiError.badRequest('Archived papers cannot be edited');
  }

  const body = params.body;
  const nextCategoryId =
    body.educationCategoryId !== undefined
      ? String(body.educationCategoryId)
      : paper.educationCategoryId?.toString();

  const resolveNullable = (key: string, existing?: Types.ObjectId | null) => {
    if (body[key] === null) return null;
    if (body[key] !== undefined) return String(body[key]);
    return existing?.toString() ?? null;
  };

  const nextAuthorityId = resolveNullable('authorityId', paper.authorityId);
  const nextInstitutionId = resolveNullable('institutionId', paper.institutionId);
  const nextProgramId = resolveNullable('programId', paper.programId);
  const nextLevelId = resolveNullable('academicLevelId', paper.academicLevelId);
  const nextSessionId = resolveNullable('academicSessionId', paper.academicSessionId);
  const nextSubjectId = resolveNullable('subjectId', paper.subjectId);
  const nextYear =
    body.paperYear !== undefined ? Number(body.paperYear) : (paper.paperYear ?? paper.year);

  if (nextCategoryId) {
    await validateAcademicHierarchy({
      educationCategoryId: nextCategoryId,
      authorityId: nextAuthorityId,
      institutionId: nextInstitutionId,
      programId: nextProgramId,
      academicLevelId: nextLevelId,
      academicSessionId: nextSessionId,
      subjectId: nextSubjectId,
      paperYear: nextYear,
      examType:
        body.examType !== undefined ? String(body.examType) : (paper.examType ?? null),
    });
  }

  let newFileKey: string | null = null;
  const oldFileKey = paper.originalFile?.fileKey ?? null;
  const storage = getObjectStorage();

  if (params.file) {
    const pdf = validatePdfUpload(params.file);
    newFileKey = buildPyqPaperPdfKey({
      paperYear: nextYear,
      uniqueId: randomUUID(),
      filename: pdf.originalName,
    });
    await storage.putObject({
      key: newFileKey,
      body: pdf.buffer,
      contentType: 'application/pdf',
    });
    paper.originalFile = {
      storageProvider: storage.providerName,
      fileKey: newFileKey,
      originalFileName: pdf.originalName,
      mimeType: 'application/pdf',
      fileSize: pdf.buffer.length,
    };
  }

  try {
    if (body.title !== undefined) paper.title = String(body.title).trim();
    if (body.description !== undefined) paper.description = String(body.description);
    if (nextCategoryId) paper.educationCategoryId = new Types.ObjectId(nextCategoryId);
    paper.authorityId = nextAuthorityId ? new Types.ObjectId(nextAuthorityId) : undefined;
    paper.institutionId = nextInstitutionId ? new Types.ObjectId(nextInstitutionId) : null;
    paper.programId = nextProgramId ? new Types.ObjectId(nextProgramId) : undefined;
    paper.academicLevelId = nextLevelId ? new Types.ObjectId(nextLevelId) : undefined;
    paper.academicSessionId = nextSessionId ? new Types.ObjectId(nextSessionId) : undefined;
    paper.subjectId = nextSubjectId ? new Types.ObjectId(nextSubjectId) : undefined;
    if (body.stream === null) paper.stream = undefined;
    else if (body.stream !== undefined) paper.stream = String(body.stream);
    if (nextYear != null) {
      paper.paperYear = nextYear;
      paper.year = nextYear;
    }
    if (body.examType !== undefined) paper.examType = String(body.examType);
    if (body.examSession !== undefined) paper.examSession = String(body.examSession);
    if (body.examStage !== undefined) paper.examStage = String(body.examStage);
    if (body.examDate !== undefined) paper.examDate = new Date(String(body.examDate));
    if (body.shift !== undefined) paper.shift = String(body.shift);
    if (body.paperCode !== undefined) paper.paperCode = String(body.paperCode);
    if (body.setCode !== undefined) paper.setCode = String(body.setCode);
    if (body.language !== undefined) paper.language = String(body.language).toLowerCase();
    if (body.totalMarks !== undefined) paper.totalMarks = Number(body.totalMarks);
    if (body.durationMinutes !== undefined) paper.durationMinutes = Number(body.durationMinutes);
    if (body.instructions !== undefined) paper.instructions = String(body.instructions);
    if (body.needsAdminReview !== undefined) {
      paper.needsAdminReview = Boolean(body.needsAdminReview);
    } else if (nextCategoryId && paper.originalFile) {
      paper.needsAdminReview = false;
    }
    paper.updatedBy = new Types.ObjectId(params.ctx.adminId);
    await paper.save();

    if (newFileKey && oldFileKey && oldFileKey !== newFileKey) {
      await storage.deleteObject(oldFileKey).catch(() => undefined);
    }

    await writeAdminAuditLog({
      adminId: params.ctx.adminId,
      action: AdminAuditAction.QUESTION_PAPER_UPDATE,
      resourceType: 'QuestionPaper',
      resourceId: paper._id,
      changes: { after: { title: paper.title, status: paper.status } },
      ipAddress: params.ctx.ipAddress,
      userAgent: params.ctx.userAgent,
    });

    const [hydrated] = await hydratePapers([paper.toObject()]);
    return hydrated;
  } catch (err) {
    if (newFileKey) await storage.deleteObject(newFileKey).catch(() => undefined);
    throw err;
  }
}

export async function adminPublishPyq(params: {
  ctx: AdminCtx;
  id: string;
  publish: boolean;
}) {
  assertObjectId(params.id, 'id');
  const paper = await QuestionPaper.findById(params.id);
  if (!paper) throw ApiError.notFound('Question paper not found');
  if (paper.status === QuestionPaperStatus.ARCHIVED) {
    throw ApiError.badRequest('Archived papers cannot be published');
  }

  if (params.publish) {
    if (!paper.originalFile?.fileKey) {
      throw ApiError.badRequest('Cannot publish paper without an uploaded PDF');
    }
    if (!paper.educationCategoryId) {
      throw ApiError.badRequest('Cannot publish paper without an education category');
    }
    await validateAcademicHierarchy({
      educationCategoryId: paper.educationCategoryId.toString(),
      authorityId: paper.authorityId?.toString() ?? null,
      institutionId: paper.institutionId?.toString() ?? null,
      programId: paper.programId?.toString() ?? null,
      academicLevelId: paper.academicLevelId?.toString() ?? null,
      academicSessionId: paper.academicSessionId?.toString() ?? null,
      subjectId: paper.subjectId?.toString() ?? null,
      paperYear: paper.paperYear ?? paper.year ?? null,
      examType: paper.examType ?? null,
    });
    paper.status = QuestionPaperStatus.PUBLISHED;
    paper.publishedBy = new Types.ObjectId(params.ctx.adminId);
    paper.publishedAt = new Date();
    paper.needsAdminReview = false;
  } else {
    paper.status = QuestionPaperStatus.DRAFT;
  }

  paper.updatedBy = new Types.ObjectId(params.ctx.adminId);
  await paper.save();

  await writeAdminAuditLog({
    adminId: params.ctx.adminId,
    action: AdminAuditAction.QUESTION_PAPER_PUBLISH,
    resourceType: 'QuestionPaper',
    resourceId: paper._id,
    changes: { after: { status: paper.status } },
    ipAddress: params.ctx.ipAddress,
    userAgent: params.ctx.userAgent,
  });

  const [hydrated] = await hydratePapers([paper.toObject()]);
  return hydrated;
}

export async function adminArchivePyq(params: { ctx: AdminCtx; id: string }) {
  assertObjectId(params.id, 'id');
  const paper = await QuestionPaper.findById(params.id);
  if (!paper) throw ApiError.notFound('Question paper not found');
  paper.status = QuestionPaperStatus.ARCHIVED;
  paper.updatedBy = new Types.ObjectId(params.ctx.adminId);
  await paper.save();

  const [hydrated] = await hydratePapers([paper.toObject()]);
  return hydrated;
}

export async function adminGetPyqViewUrl(id: string) {
  assertObjectId(id, 'id');
  const paper = await QuestionPaper.findById(id).lean();
  if (!paper) throw ApiError.notFound('Question paper not found');
  const fileKey = paper.originalFile?.fileKey || paper.sourceDocumentStorageKey;
  if (!fileKey) throw ApiError.badRequest('This paper does not have a PDF uploaded yet');

  const env = getEnv();
  const storage = getObjectStorage();
  const fileName = paper.originalFile?.originalFileName || `${paper.title}.pdf`;
  const signed = await storage.createDownloadUrl({
    key: fileKey,
    expiresInSeconds: env.STORAGE_READ_URL_EXPIRES_SECONDS,
    filename: fileName,
    disposition: 'inline',
  });
  return {
    url: signed.url,
    expiresInSeconds: signed.expiresInSeconds,
    fileName,
    mimeType: paper.originalFile?.mimeType ?? 'application/pdf',
    fileSize: paper.originalFile?.fileSize ?? null,
  };
}

// ─── Student PYQ Browsing & Secure PDF Access ───────────────────────────────

async function getStudentInstitutionId(userId: string): Promise<string | null> {
  const profile = await UserProfile.findOne({ userId })
    .select('education.institutionId')
    .lean();
  return profile?.education?.institutionId?.toString() ?? null;
}

/**
 * Builds institution visibility clause enforced strictly on the backend:
 * - University-wide / public papers (institutionId == null) are visible to all eligible students.
 * - College-specific papers (institutionId != null) are visible ONLY to students of that institution.
 */
function buildStudentVisibilityFilter(
  studentInstitutionId: string | null,
  requestedInstitutionId?: string
): Record<string, unknown> {
  if (requestedInstitutionId) {
    assertObjectId(requestedInstitutionId, 'institutionId');
    // If student asks for a specific college's view:
    // - Always include university-wide papers (institutionId: null)
    // - Include college-internal papers ONLY if it matches the student's verified institutionId
    if (studentInstitutionId && studentInstitutionId === requestedInstitutionId) {
      return {
        $or: [
          { institutionId: null },
          { institutionId: { $exists: false } },
          { institutionId: new Types.ObjectId(studentInstitutionId) },
        ],
      };
    }
    return {
      $or: [{ institutionId: null }, { institutionId: { $exists: false } }],
    };
  }

  if (studentInstitutionId) {
    return {
      $or: [
        { institutionId: null },
        { institutionId: { $exists: false } },
        { institutionId: new Types.ObjectId(studentInstitutionId) },
      ],
    };
  }

  return {
    $or: [{ institutionId: null }, { institutionId: { $exists: false } }],
  };
}

export async function studentGetPyqFilters(
  userId: string,
  query: {
    educationCategoryId?: string;
    authorityId?: string;
    institutionId?: string;
    programId?: string;
    academicLevelId?: string;
    academicSessionId?: string;
    stream?: string;
    subjectId?: string;
  }
) {
  const catCount = await EducationCategory.countDocuments();
  if (catCount === 0) {
    await ensureDefaultEducationCategories();
  }

  const studentInstId = await getStudentInstitutionId(userId);
  const categories = await EducationCategory.find({ status: AcademicEntityStatus.ACTIVE })
    .sort({ sortOrder: 1, name: 1 })
    .lean();

  const authFilter: Record<string, unknown> = { status: AcademicEntityStatus.ACTIVE };
  if (query.educationCategoryId) {
    assertObjectId(query.educationCategoryId, 'educationCategoryId');
    // Include untagged authorities so boards/universities created without a category
    // still appear in student browse filters.
    authFilter.$or = [
      { educationCategoryId: query.educationCategoryId },
      { educationCategoryId: null },
      { educationCategoryId: { $exists: false } },
    ];
  }

  const instFilter: Record<string, unknown> = { status: AcademicEntityStatus.ACTIVE };
  if (query.authorityId) {
    assertObjectId(query.authorityId, 'authorityId');
    instFilter.affiliatedAuthorityId = query.authorityId;
  }

  const progFilter: Record<string, unknown> = { status: AcademicEntityStatus.ACTIVE };
  if (query.educationCategoryId) progFilter.educationCategoryId = query.educationCategoryId;
  if (query.authorityId) {
    progFilter.$or = [{ authorityId: query.authorityId }, { authorityId: null }, { authorityId: { $exists: false } }];
  }

  const lvlFilter: Record<string, unknown> = { status: AcademicEntityStatus.ACTIVE };
  if (query.educationCategoryId) lvlFilter.educationCategoryId = query.educationCategoryId;
  if (query.programId) {
    assertObjectId(query.programId, 'programId');
    lvlFilter.$or = [{ programId: query.programId }, { programId: null }, { programId: { $exists: false } }];
  } else if (query.authorityId) {
    lvlFilter.$or = [
      { authorityId: query.authorityId },
      { authorityId: null },
      { authorityId: { $exists: false } },
    ];
  }

  const sessFilter: Record<string, unknown> = { status: AcademicEntityStatus.ACTIVE };
  if (query.educationCategoryId) sessFilter.educationCategoryId = query.educationCategoryId;
  if (query.programId) {
    sessFilter.$or = [{ programId: query.programId }, { programId: null }, { programId: { $exists: false } }];
  }

  const subFilter: Record<string, unknown> = { status: AcademicEntityStatus.ACTIVE };
  if (query.educationCategoryId) subFilter.educationCategoryId = query.educationCategoryId;
  if (query.authorityId) {
    subFilter.$and = [
      ...(Array.isArray(subFilter.$and) ? subFilter.$and : []),
      {
        $or: [
          { authorityId: query.authorityId },
          { authorityId: null },
          { authorityId: { $exists: false } },
        ],
      },
    ];
  }
  if (query.programId) {
    subFilter.$and = [
      ...(Array.isArray(subFilter.$and) ? subFilter.$and : []),
      {
        $or: [
          { programId: query.programId },
          { programId: null },
          { programId: { $exists: false } },
        ],
      },
    ];
  }
  if (query.academicLevelId) {
    assertObjectId(query.academicLevelId, 'academicLevelId');
    subFilter.academicLevelId = query.academicLevelId;
  }

  const paperYearFilter: Record<string, unknown> = {
    status: QuestionPaperStatus.PUBLISHED,
    'originalFile.fileKey': { $exists: true, $ne: null },
    ...buildStudentVisibilityFilter(studentInstId, query.institutionId),
  };
  if (query.educationCategoryId) paperYearFilter.educationCategoryId = query.educationCategoryId;
  if (query.authorityId) paperYearFilter.authorityId = query.authorityId;
  if (query.programId) paperYearFilter.programId = query.programId;
  if (query.academicLevelId) paperYearFilter.academicLevelId = query.academicLevelId;
  if (query.academicSessionId) {
    assertObjectId(query.academicSessionId, 'academicSessionId');
    paperYearFilter.academicSessionId = query.academicSessionId;
  }
  if (query.subjectId) {
    assertObjectId(query.subjectId, 'subjectId');
    paperYearFilter.subjectId = query.subjectId;
  }

  const [authorities, institutions, programs, academicLevels, academicSessions, allSubjects, rawYears] =
    await Promise.all([
      ExamAuthority.find(authFilter).sort({ name: 1 }).lean(),
      query.authorityId ? Institution.find(instFilter).sort({ name: 1 }).lean() : Promise.resolve([]),
      Program.find(progFilter).sort({ name: 1 }).lean(),
      AcademicLevel.find(lvlFilter).sort({ sortOrder: 1, displayOrder: 1, name: 1 }).lean(),
      AcademicSession.find(sessFilter).sort({ startYear: -1 }).lean(),
      PyqSubject.find(subFilter).sort({ displayOrder: 1, name: 1 }).lean(),
      QuestionPaper.distinct('paperYear', paperYearFilter),
    ]);

  const streams = [
    ...new Set(allSubjects.map((s) => s.stream?.trim()).filter((v): v is string => Boolean(v))),
  ].sort();

  const subjects = query.stream
    ? allSubjects.filter((s) => (s.stream || '').toLowerCase() === query.stream!.toLowerCase())
    : allSubjects;

  const years = (rawYears as Array<number | null>)
    .filter((y): y is number => typeof y === 'number')
    .sort((a, b) => b - a);

  const [examStages, examSessions, shifts] = await Promise.all([
    QuestionPaper.distinct('examStage', paperYearFilter),
    QuestionPaper.distinct('examSession', paperYearFilter),
    QuestionPaper.distinct('shift', paperYearFilter),
  ]);

  return {
    studentInstitutionId: studentInstId,
    selectedCategory:
      categories.find((c) => c._id.toString() === query.educationCategoryId)?.name ?? null,
    categories: categories.map((c) => ({
      id: c._id.toString(),
      name: c.name,
      label: c.label,
      description: c.description ?? null,
    })),
    authorities: authorities.map((a) => ({
      id: a._id.toString(),
      name: a.name,
      shortName: a.shortName,
      type: a.type,
      educationCategoryId: a.educationCategoryId?.toString() ?? null,
      state: a.state ?? null,
    })),
    institutions: institutions.map((i) => ({
      id: i._id.toString(),
      name: i.name,
      shortName: i.shortName ?? null,
      institutionType: i.institutionType,
      affiliatedAuthorityId: i.affiliatedAuthorityId?.toString() ?? null,
      city: i.city ?? null,
    })),
    programs: programs.map((p) => ({
      id: p._id.toString(),
      name: p.name,
      shortName: p.shortName,
      programType: p.programType,
      durationYears: p.durationYears ?? null,
    })),
    academicLevels: academicLevels.map((l) => ({
      id: l._id.toString(),
      name: l.name,
      code: l.code,
      levelType: l.levelType,
      programId: l.programId?.toString() ?? null,
    })),
    academicSessions: academicSessions.map((s) => ({
      id: s._id.toString(),
      name: s.name,
      startYear: s.startYear,
      endYear: s.endYear,
      programId: s.programId?.toString() ?? null,
    })),
    streams,
    subjects: subjects.map((s) => ({
      id: s._id.toString(),
      name: s.name,
      code: s.code,
      stream: s.stream ?? null,
      academicLevelId: s.academicLevelId?.toString() ?? null,
      programId: s.programId?.toString() ?? null,
    })),
    years,
    examStages: (examStages as Array<string | null>)
      .filter((v): v is string => Boolean(v && String(v).trim()))
      .sort(),
    examSessions: (examSessions as Array<string | null>)
      .filter((v): v is string => Boolean(v && String(v).trim()))
      .sort(),
    shifts: (shifts as Array<string | null>)
      .filter((v): v is string => Boolean(v && String(v).trim()))
      .sort(),
  };
}

export async function studentListPyqs(
  userId: string,
  query: {
    page: number;
    limit: number;
    search?: string;
    educationCategoryId?: string;
    authorityId?: string;
    institutionId?: string;
    programId?: string;
    academicLevelId?: string;
    academicSessionId?: string;
    subjectId?: string;
    stream?: string;
    paperYear?: number;
    examStage?: string;
    examSession?: string;
    shift?: string;
  }
) {
  const studentInstId = await getStudentInstitutionId(userId);
  const visibility = buildStudentVisibilityFilter(studentInstId, query.institutionId);

  const andClauses: Record<string, unknown>[] = [
    { status: QuestionPaperStatus.PUBLISHED },
    { 'originalFile.fileKey': { $exists: true, $ne: null } },
    visibility,
  ];

  const idFields: Array<
    [
      keyof typeof query,
      'educationCategoryId' | 'authorityId' | 'programId' | 'academicLevelId' | 'academicSessionId' | 'subjectId'
    ]
  > = [
    ['educationCategoryId', 'educationCategoryId'],
    ['authorityId', 'authorityId'],
    ['programId', 'programId'],
    ['academicLevelId', 'academicLevelId'],
    ['academicSessionId', 'academicSessionId'],
    ['subjectId', 'subjectId'],
  ];

  for (const [qk, fk] of idFields) {
    const val = query[qk];
    if (typeof val === 'string') {
      assertObjectId(val, fk);
      andClauses.push({ [fk]: val });
    }
  }

  if (query.paperYear != null) {
    andClauses.push({ $or: [{ paperYear: query.paperYear }, { year: query.paperYear }] });
  }
  if (query.stream) andClauses.push({ stream: new RegExp(`^${escapeRegex(query.stream)}$`, 'i') });
  if (query.examStage) andClauses.push({ examStage: new RegExp(escapeRegex(query.examStage), 'i') });
  if (query.examSession) {
    andClauses.push({ examSession: new RegExp(escapeRegex(query.examSession), 'i') });
  }
  if (query.shift) andClauses.push({ shift: new RegExp(escapeRegex(query.shift), 'i') });

  if (query.search) {
    const rx = new RegExp(escapeRegex(query.search), 'i');
    andClauses.push({
      $or: [
        { title: rx },
        { paperCode: rx },
        { examSession: rx },
        { examStage: rx },
        { description: rx },
      ],
    });
  }

  const filter = { $and: andClauses };
  const skip = (query.page - 1) * query.limit;

  const [docs, total] = await Promise.all([
    QuestionPaper.find(filter)
      .sort({ paperYear: -1, publishedAt: -1 })
      .skip(skip)
      .limit(query.limit)
      .lean(),
    QuestionPaper.countDocuments(filter),
  ]);

  const items = await hydratePapers(docs, { viewerMode: true });
  return {
    items,
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

async function requireVisiblePublishedPaper(userId: string, paperId: string) {
  assertObjectId(paperId, 'id');
  const paper = await QuestionPaper.findById(paperId).lean();
  if (!paper || paper.status !== QuestionPaperStatus.PUBLISHED) {
    throw ApiError.notFound('Question paper not found');
  }
  if (paper.institutionId) {
    const studentInstId = await getStudentInstitutionId(userId);
    if (!studentInstId || studentInstId !== paper.institutionId.toString()) {
      throw ApiError.forbidden('You do not have access to this institution-specific paper');
    }
  }
  return paper;
}

export async function studentGetPyq(userId: string, id: string) {
  const paper = await requireVisiblePublishedPaper(userId, id);
  const [hydrated] = await hydratePapers([paper], { viewerMode: true });
  return hydrated;
}

export async function studentGetPyqFileUrl(params: {
  userId: string;
  id: string;
  disposition: 'inline' | 'attachment';
}) {
  const paper = await requireVisiblePublishedPaper(params.userId, params.id);
  const fileKey = paper.originalFile?.fileKey;
  if (!fileKey) {
    throw ApiError.notFound('Original PDF is not available for this paper');
  }

  const env = getEnv();
  const storage = getObjectStorage();
  const fileName = paper.originalFile?.originalFileName || `${paper.title}.pdf`;
  const signed = await storage.createDownloadUrl({
    key: fileKey,
    expiresInSeconds: env.STORAGE_READ_URL_EXPIRES_SECONDS,
    filename: fileName,
    disposition: params.disposition,
  });

  return {
    url: signed.url,
    expiresInSeconds: signed.expiresInSeconds,
    fileName,
    mimeType: paper.originalFile?.mimeType ?? 'application/pdf',
    fileSize: paper.originalFile?.fileSize ?? null,
    disposition: params.disposition,
  };
}
