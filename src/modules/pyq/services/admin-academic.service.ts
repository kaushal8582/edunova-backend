import {
  AcademicEntityStatus,
  ExamStatus,
  SyllabusStatus,
  type AcademicLevelType as AcademicLevelTypeValue,
  type ExamCategory as ExamCategoryValue,
  type SyllabusStatus as SyllabusStatusValue,
} from '../../../constants/pyq.constants';
import { AdminAuditAction } from '../../shared/constants';
import { writeAdminAuditLog } from '../../admin/services/audit.service';
import { ApiError } from '../../../utils/ApiError';
import { isDuplicateKeyError, isValidObjectId } from '../../../utils/mongo';
import { ensureUniqueSlug, slugify } from '../../../utils/slug';
import { AcademicLevel } from '../models/academic-level.model';
import { Exam } from '../models/exam.model';
import { PyqChapter } from '../models/chapter.model';
import { PyqSubject } from '../models/subject.model';
import { PyqTopic } from '../models/topic.model';
import { Syllabus } from '../models/syllabus.model';
import {
  assertSameExamContext,
  requireAcademicLevel,
  requireChapter,
  requireExam,
  requireSubject,
  requireSyllabus,
  requireTopic,
  wouldCreateChapterCycle,
  wouldCreateTopicCycle,
} from '../utils/academic-guards';
import {
  serializeAcademicLevel,
  serializeChapter,
  serializeExam,
  serializeSubject,
  serializeSyllabus,
  serializeTopic,
} from '../utils/serializers';
import type {
  AcademicStructureQuery,
  CreateAcademicLevelInput,
  CreateChapterInput,
  CreateExamInput,
  CreateSubjectInput,
  CreateSyllabusInput,
  CreateTopicInput,
  ListAcademicLevelsQuery,
  ListChaptersQuery,
  ListExamsQuery,
  ListSubjectsQuery,
  ListSyllabiQuery,
  ListTopicsQuery,
  UpdateAcademicLevelInput,
  UpdateChapterInput,
  UpdateExamInput,
  UpdateSubjectInput,
  UpdateSyllabusInput,
  UpdateTopicInput,
} from '../validators/admin-academic.validators';

type AuditCtx = { adminId: string; ipAddress?: string; userAgent?: string };

// ─── Exams ──────────────────────────────────────────────────────────────────

export async function createExam(params: AuditCtx & { input: CreateExamInput }) {
  const input = params.input;
  const base = input.slug ? slugify(input.slug) : slugify(input.name);
  const slug = await ensureUniqueSlug(base, async (s) => Boolean(await Exam.exists({ slug: s })));
  const code = input.code.trim().toUpperCase();

  try {
    const exam = await Exam.create({
      name: input.name,
      slug,
      code,
      category: input.category as ExamCategoryValue,
      conductingOrganization: input.conductingOrganization,
      description: input.description,
      logoStorageKey: input.logoStorageKey,
      supportedLanguages: input.supportedLanguages,
      status: ExamStatus.ACTIVE,
      createdBy: params.adminId,
    });

    await writeAdminAuditLog({
      adminId: params.adminId,
      action: AdminAuditAction.EXAM_CREATE,
      resourceType: 'Exam',
      resourceId: exam._id,
      changes: { after: { name: exam.name, slug: exam.slug, code: exam.code } },
      ipAddress: params.ipAddress,
      userAgent: params.userAgent,
    });

    return serializeExam(exam.toObject());
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw ApiError.conflict('Exam slug or code already exists');
    }
    throw error;
  }
}

export async function listExams(query: ListExamsQuery) {
  const filter: Record<string, unknown> = {};
  if (query.status) filter.status = query.status;
  if (query.category) filter.category = query.category;
  if (query.search) {
    filter.$or = [
      { name: { $regex: query.search, $options: 'i' } },
      { code: { $regex: query.search, $options: 'i' } },
      { slug: { $regex: query.search, $options: 'i' } },
    ];
  }

  const skip = (query.page - 1) * query.limit;
  const [items, total] = await Promise.all([
    Exam.find(filter).sort({ name: 1 }).skip(skip).limit(query.limit).lean(),
    Exam.countDocuments(filter),
  ]);

  return {
    items: items.map(serializeExam),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

export async function getExam(examId: string) {
  const exam = await requireExam(examId);
  return serializeExam(exam);
}

export async function updateExam(
  params: AuditCtx & { examId: string; input: UpdateExamInput }
) {
  if (!isValidObjectId(params.examId)) throw ApiError.badRequest('Invalid exam id');
  const exam = await Exam.findById(params.examId);
  if (!exam) throw ApiError.notFound('Exam not found');

  const input = params.input;
  if (input.name !== undefined) exam.name = input.name;
  if (input.code !== undefined) exam.code = input.code.trim().toUpperCase();
  if (input.category !== undefined) exam.category = input.category as typeof exam.category;
  if (input.conductingOrganization !== undefined) {
    exam.conductingOrganization = input.conductingOrganization;
  }
  if (input.description !== undefined) exam.description = input.description;
  if (input.logoStorageKey !== undefined) exam.logoStorageKey = input.logoStorageKey;
  if (input.supportedLanguages !== undefined) {
    exam.supportedLanguages = input.supportedLanguages;
  }
  if (input.status !== undefined) exam.status = input.status as typeof exam.status;
  if (input.slug !== undefined) {
    const slug = slugify(input.slug);
    const taken = await Exam.exists({ slug, _id: { $ne: exam._id } });
    if (taken) throw ApiError.conflict('Exam slug already exists');
    exam.slug = slug;
  }
  exam.updatedBy = params.adminId as never;

  try {
    await exam.save();
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw ApiError.conflict('Exam slug or code already exists');
    }
    throw error;
  }

  await writeAdminAuditLog({
    adminId: params.adminId,
    action: AdminAuditAction.EXAM_UPDATE,
    resourceType: 'Exam',
    resourceId: exam._id,
    changes: { after: { name: exam.name, status: exam.status, slug: exam.slug } },
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
  });

  return serializeExam(exam.toObject());
}

export async function archiveExam(params: AuditCtx & { examId: string }) {
  return updateExam({
    ...params,
    input: { status: ExamStatus.INACTIVE },
  });
}

// ─── Academic levels ────────────────────────────────────────────────────────

export async function createAcademicLevel(
  params: AuditCtx & { input: CreateAcademicLevelInput }
) {
  const input = params.input;
  await requireExam(input.examId);

  try {
    const level = await AcademicLevel.create({
      examId: input.examId,
      name: input.name,
      code: input.code.trim().toUpperCase(),
      levelType: input.levelType as AcademicLevelTypeValue,
      displayOrder: input.displayOrder,
      status: AcademicEntityStatus.ACTIVE,
      createdBy: params.adminId,
    });

    await writeAdminAuditLog({
      adminId: params.adminId,
      action: AdminAuditAction.OTHER,
      resourceType: 'AcademicLevel',
      resourceId: level._id,
      changes: {
        after: { examId: input.examId, name: level.name, code: level.code },
        meta: { auditHint: 'ACADEMIC_LEVEL_CREATE' },
      },
      ipAddress: params.ipAddress,
      userAgent: params.userAgent,
    });

    return serializeAcademicLevel(level.toObject());
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw ApiError.conflict('Academic level code already exists for this exam');
    }
    throw error;
  }
}

export async function listAcademicLevels(query: ListAcademicLevelsQuery) {
  const filter: Record<string, unknown> = {};
  if (query.examId) {
    if (!isValidObjectId(query.examId)) throw ApiError.badRequest('Invalid examId');
    filter.examId = query.examId;
  }
  if (query.status) filter.status = query.status;

  const items = await AcademicLevel.find(filter)
    .sort({ displayOrder: 1, name: 1 })
    .lean();
  return { items: items.map(serializeAcademicLevel) };
}

export async function getAcademicLevel(levelId: string) {
  const level = await requireAcademicLevel(levelId);
  return serializeAcademicLevel(level);
}

export async function updateAcademicLevel(
  params: AuditCtx & { levelId: string; input: UpdateAcademicLevelInput }
) {
  if (!isValidObjectId(params.levelId)) throw ApiError.badRequest('Invalid level id');
  const level = await AcademicLevel.findById(params.levelId);
  if (!level) throw ApiError.notFound('Academic level not found');

  const input = params.input;
  if (input.name !== undefined) level.name = input.name;
  if (input.code !== undefined) level.code = input.code.trim().toUpperCase();
  if (input.levelType !== undefined) level.levelType = input.levelType as typeof level.levelType;
  if (input.displayOrder !== undefined) level.displayOrder = input.displayOrder;
  if (input.status !== undefined) level.status = input.status as typeof level.status;
  level.updatedBy = params.adminId as never;

  try {
    await level.save();
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw ApiError.conflict('Academic level code already exists for this exam');
    }
    throw error;
  }

  await writeAdminAuditLog({
    adminId: params.adminId,
    action: AdminAuditAction.OTHER,
    resourceType: 'AcademicLevel',
    resourceId: level._id,
    changes: {
      after: { name: level.name, status: level.status, code: level.code },
      meta: { auditHint: 'ACADEMIC_LEVEL_UPDATE' },
    },
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
  });

  return serializeAcademicLevel(level.toObject());
}

export async function archiveAcademicLevel(params: AuditCtx & { levelId: string }) {
  return updateAcademicLevel({
    ...params,
    input: { status: AcademicEntityStatus.INACTIVE },
  });
}

// ─── Subjects ───────────────────────────────────────────────────────────────

export async function createSubject(params: AuditCtx & { input: CreateSubjectInput }) {
  const input = params.input;
  await requireExam(input.examId);

  const base = input.slug ? slugify(input.slug) : slugify(input.name);
  const slug = await ensureUniqueSlug(base, async (s) =>
    Boolean(await PyqSubject.exists({ examId: input.examId, slug: s }))
  );

  try {
    const subject = await PyqSubject.create({
      examId: input.examId,
      name: input.name,
      slug,
      code: input.code.trim().toUpperCase(),
      description: input.description,
      languages: input.languages,
      displayOrder: input.displayOrder,
      status: AcademicEntityStatus.ACTIVE,
      createdBy: params.adminId,
    });

    await writeAdminAuditLog({
      adminId: params.adminId,
      action: AdminAuditAction.SUBJECT_CREATE,
      resourceType: 'PyqSubject',
      resourceId: subject._id,
      changes: { after: { examId: input.examId, name: subject.name, slug: subject.slug } },
      ipAddress: params.ipAddress,
      userAgent: params.userAgent,
    });

    return serializeSubject(subject.toObject());
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw ApiError.conflict('Subject slug or code already exists for this exam');
    }
    throw error;
  }
}

export async function listSubjects(query: ListSubjectsQuery) {
  const filter: Record<string, unknown> = {};
  if (query.examId) {
    if (!isValidObjectId(query.examId)) throw ApiError.badRequest('Invalid examId');
    filter.examId = query.examId;
  }
  if (query.status) filter.status = query.status;
  if (query.search) {
    filter.$or = [
      { name: { $regex: query.search, $options: 'i' } },
      { code: { $regex: query.search, $options: 'i' } },
      { slug: { $regex: query.search, $options: 'i' } },
    ];
  }

  const skip = (query.page - 1) * query.limit;
  const [items, total] = await Promise.all([
    PyqSubject.find(filter)
      .sort({ displayOrder: 1, name: 1 })
      .skip(skip)
      .limit(query.limit)
      .lean(),
    PyqSubject.countDocuments(filter),
  ]);

  return {
    items: items.map(serializeSubject),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

export async function getSubject(subjectId: string) {
  const subject = await requireSubject(subjectId);
  return serializeSubject(subject);
}

export async function updateSubject(
  params: AuditCtx & { subjectId: string; input: UpdateSubjectInput }
) {
  if (!isValidObjectId(params.subjectId)) throw ApiError.badRequest('Invalid subject id');
  const subject = await PyqSubject.findById(params.subjectId);
  if (!subject) throw ApiError.notFound('Subject not found');

  const input = params.input;
  if (input.name !== undefined) subject.name = input.name;
  if (input.code !== undefined) subject.code = input.code.trim().toUpperCase();
  if (input.description !== undefined) subject.description = input.description;
  if (input.languages !== undefined) subject.languages = input.languages;
  if (input.displayOrder !== undefined) subject.displayOrder = input.displayOrder;
  if (input.status !== undefined) subject.status = input.status as typeof subject.status;
  if (input.slug !== undefined) {
    const slug = slugify(input.slug);
    const taken = await PyqSubject.exists({
      examId: subject.examId,
      slug,
      _id: { $ne: subject._id },
    });
    if (taken) throw ApiError.conflict('Subject slug already exists for this exam');
    subject.slug = slug;
  }
  subject.updatedBy = params.adminId as never;

  try {
    await subject.save();
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw ApiError.conflict('Subject slug or code already exists for this exam');
    }
    throw error;
  }

  await writeAdminAuditLog({
    adminId: params.adminId,
    action: AdminAuditAction.SUBJECT_UPDATE,
    resourceType: 'PyqSubject',
    resourceId: subject._id,
    changes: { after: { name: subject.name, status: subject.status, slug: subject.slug } },
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
  });

  return serializeSubject(subject.toObject());
}

export async function archiveSubject(params: AuditCtx & { subjectId: string }) {
  return updateSubject({
    ...params,
    input: { status: AcademicEntityStatus.INACTIVE },
  });
}

// ─── Syllabi ────────────────────────────────────────────────────────────────

export async function createSyllabus(params: AuditCtx & { input: CreateSyllabusInput }) {
  const input = params.input;
  await assertSameExamContext({
    examId: input.examId,
    subjectId: input.subjectId,
    academicLevelId: input.academicLevelId,
  });

  try {
    const syllabus = await Syllabus.create({
      examId: input.examId,
      academicLevelId: input.academicLevelId || undefined,
      subjectId: input.subjectId,
      name: input.name,
      version: input.version,
      effectiveFrom: input.effectiveFrom,
      effectiveTo: input.effectiveTo,
      status: (input.status ?? SyllabusStatus.DRAFT) as SyllabusStatusValue,
      createdBy: params.adminId,
    });

    await writeAdminAuditLog({
      adminId: params.adminId,
      action: AdminAuditAction.SYLLABUS_CREATE,
      resourceType: 'Syllabus',
      resourceId: syllabus._id,
      changes: {
        after: {
          examId: input.examId,
          subjectId: input.subjectId,
          version: syllabus.version,
          name: syllabus.name,
        },
      },
      ipAddress: params.ipAddress,
      userAgent: params.userAgent,
    });

    return serializeSyllabus(syllabus.toObject());
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw ApiError.conflict('Syllabus version already exists for this exam/subject/level');
    }
    throw error;
  }
}

export async function listSyllabi(query: ListSyllabiQuery) {
  const filter: Record<string, unknown> = {};
  if (query.examId) {
    if (!isValidObjectId(query.examId)) throw ApiError.badRequest('Invalid examId');
    filter.examId = query.examId;
  }
  if (query.subjectId) {
    if (!isValidObjectId(query.subjectId)) throw ApiError.badRequest('Invalid subjectId');
    filter.subjectId = query.subjectId;
  }
  if (query.academicLevelId) {
    if (!isValidObjectId(query.academicLevelId)) {
      throw ApiError.badRequest('Invalid academicLevelId');
    }
    filter.academicLevelId = query.academicLevelId;
  }
  if (query.status) filter.status = query.status;

  const skip = (query.page - 1) * query.limit;
  const [items, total] = await Promise.all([
    Syllabus.find(filter).sort({ createdAt: -1 }).skip(skip).limit(query.limit).lean(),
    Syllabus.countDocuments(filter),
  ]);

  return {
    items: items.map(serializeSyllabus),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

export async function getSyllabus(syllabusId: string) {
  const syllabus = await requireSyllabus(syllabusId);
  return serializeSyllabus(syllabus);
}

export async function updateSyllabus(
  params: AuditCtx & { syllabusId: string; input: UpdateSyllabusInput }
) {
  if (!isValidObjectId(params.syllabusId)) throw ApiError.badRequest('Invalid syllabus id');
  const syllabus = await Syllabus.findById(params.syllabusId);
  if (!syllabus) throw ApiError.notFound('Syllabus not found');

  const input = params.input;
  if (input.academicLevelId !== undefined) {
    if (input.academicLevelId) {
      await requireAcademicLevel(input.academicLevelId, syllabus.examId.toString());
      syllabus.academicLevelId = input.academicLevelId as never;
    } else {
      syllabus.academicLevelId = undefined;
    }
  }
  if (input.name !== undefined) syllabus.name = input.name;
  if (input.version !== undefined) syllabus.version = input.version;
  if (input.effectiveFrom !== undefined) {
    syllabus.effectiveFrom = input.effectiveFrom ?? undefined;
  }
  if (input.effectiveTo !== undefined) {
    syllabus.effectiveTo = input.effectiveTo ?? undefined;
  }
  if (input.status !== undefined) syllabus.status = input.status as typeof syllabus.status;
  syllabus.updatedBy = params.adminId as never;

  try {
    await syllabus.save();
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw ApiError.conflict('Syllabus version already exists for this exam/subject/level');
    }
    throw error;
  }

  await writeAdminAuditLog({
    adminId: params.adminId,
    action: AdminAuditAction.SYLLABUS_UPDATE,
    resourceType: 'Syllabus',
    resourceId: syllabus._id,
    changes: { after: { name: syllabus.name, status: syllabus.status, version: syllabus.version } },
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
  });

  return serializeSyllabus(syllabus.toObject());
}

export async function archiveSyllabus(params: AuditCtx & { syllabusId: string }) {
  return updateSyllabus({
    ...params,
    input: { status: SyllabusStatus.ARCHIVED },
  });
}

// ─── Chapters ───────────────────────────────────────────────────────────────

export async function createChapter(params: AuditCtx & { input: CreateChapterInput }) {
  const input = params.input;
  await assertSameExamContext({
    examId: input.examId,
    subjectId: input.subjectId,
    syllabusId: input.syllabusId,
  });

  if (input.parentChapterId) {
    const parent = await requireChapter(input.parentChapterId);
    if (parent.syllabusId.toString() !== input.syllabusId) {
      throw ApiError.badRequest('Parent chapter must belong to the same syllabus');
    }
  }

  const base = input.slug ? slugify(input.slug) : slugify(input.name);
  const slug = await ensureUniqueSlug(base, async (s) =>
    Boolean(await PyqChapter.exists({ syllabusId: input.syllabusId, slug: s }))
  );

  try {
    const chapter = await PyqChapter.create({
      examId: input.examId,
      syllabusId: input.syllabusId,
      subjectId: input.subjectId,
      name: input.name,
      slug,
      chapterNumber: input.chapterNumber,
      description: input.description,
      parentChapterId: input.parentChapterId || undefined,
      displayOrder: input.displayOrder,
      status: AcademicEntityStatus.ACTIVE,
      createdBy: params.adminId,
    });

    await writeAdminAuditLog({
      adminId: params.adminId,
      action: AdminAuditAction.PYQ_CHAPTER_CREATE,
      resourceType: 'PyqChapter',
      resourceId: chapter._id,
      changes: {
        after: {
          syllabusId: input.syllabusId,
          name: chapter.name,
          slug: chapter.slug,
        },
      },
      ipAddress: params.ipAddress,
      userAgent: params.userAgent,
    });

    return serializeChapter(chapter.toObject());
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw ApiError.conflict('Chapter slug already exists in this syllabus');
    }
    throw error;
  }
}

export async function listChapters(query: ListChaptersQuery) {
  const filter: Record<string, unknown> = {};
  if (query.syllabusId) {
    if (!isValidObjectId(query.syllabusId)) throw ApiError.badRequest('Invalid syllabusId');
    filter.syllabusId = query.syllabusId;
  }
  if (query.examId) {
    if (!isValidObjectId(query.examId)) throw ApiError.badRequest('Invalid examId');
    filter.examId = query.examId;
  }
  if (query.subjectId) {
    if (!isValidObjectId(query.subjectId)) throw ApiError.badRequest('Invalid subjectId');
    filter.subjectId = query.subjectId;
  }
  if (query.status) filter.status = query.status;

  const items = await PyqChapter.find(filter)
    .sort({ displayOrder: 1, chapterNumber: 1, name: 1 })
    .lean();
  return { items: items.map(serializeChapter) };
}

export async function getChapter(chapterId: string) {
  const chapter = await requireChapter(chapterId);
  return serializeChapter(chapter);
}

export async function updateChapter(
  params: AuditCtx & { chapterId: string; input: UpdateChapterInput }
) {
  if (!isValidObjectId(params.chapterId)) throw ApiError.badRequest('Invalid chapter id');
  const chapter = await PyqChapter.findById(params.chapterId);
  if (!chapter) throw ApiError.notFound('Chapter not found');

  const input = params.input;
  if (input.parentChapterId !== undefined) {
    if (input.parentChapterId) {
      if (await wouldCreateChapterCycle(chapter._id.toString(), input.parentChapterId)) {
        throw ApiError.badRequest('Circular chapter hierarchy is not allowed');
      }
      const parent = await requireChapter(input.parentChapterId);
      if (parent.syllabusId.toString() !== chapter.syllabusId.toString()) {
        throw ApiError.badRequest('Parent chapter must belong to the same syllabus');
      }
      chapter.parentChapterId = input.parentChapterId as never;
    } else {
      chapter.parentChapterId = undefined;
    }
  }
  if (input.name !== undefined) chapter.name = input.name;
  if (input.chapterNumber !== undefined) {
    chapter.chapterNumber = input.chapterNumber ?? undefined;
  }
  if (input.description !== undefined) chapter.description = input.description ?? undefined;
  if (input.displayOrder !== undefined) chapter.displayOrder = input.displayOrder;
  if (input.status !== undefined) chapter.status = input.status as typeof chapter.status;
  if (input.slug !== undefined) {
    const slug = slugify(input.slug);
    const taken = await PyqChapter.exists({
      syllabusId: chapter.syllabusId,
      slug,
      _id: { $ne: chapter._id },
    });
    if (taken) throw ApiError.conflict('Chapter slug already exists in this syllabus');
    chapter.slug = slug;
  }
  chapter.updatedBy = params.adminId as never;

  try {
    await chapter.save();
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw ApiError.conflict('Chapter slug already exists in this syllabus');
    }
    throw error;
  }

  await writeAdminAuditLog({
    adminId: params.adminId,
    action: AdminAuditAction.PYQ_CHAPTER_UPDATE,
    resourceType: 'PyqChapter',
    resourceId: chapter._id,
    changes: { after: { name: chapter.name, status: chapter.status, slug: chapter.slug } },
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
  });

  return serializeChapter(chapter.toObject());
}

export async function archiveChapter(params: AuditCtx & { chapterId: string }) {
  return updateChapter({
    ...params,
    input: { status: AcademicEntityStatus.INACTIVE },
  });
}

// ─── Topics ─────────────────────────────────────────────────────────────────

export async function createTopic(params: AuditCtx & { input: CreateTopicInput }) {
  const input = params.input;
  await assertSameExamContext({
    examId: input.examId,
    subjectId: input.subjectId,
    syllabusId: input.syllabusId,
  });

  const chapter = await requireChapter(input.chapterId);
  if (chapter.syllabusId.toString() !== input.syllabusId) {
    throw ApiError.badRequest('Chapter does not belong to the given syllabus');
  }
  if (chapter.examId.toString() !== input.examId) {
    throw ApiError.badRequest('Chapter does not belong to the given exam');
  }
  if (chapter.subjectId.toString() !== input.subjectId) {
    throw ApiError.badRequest('Chapter does not belong to the given subject');
  }

  if (input.parentTopicId) {
    const parent = await requireTopic(input.parentTopicId);
    if (parent.chapterId.toString() !== input.chapterId) {
      throw ApiError.badRequest('Parent topic must belong to the same chapter');
    }
  }

  const base = input.slug ? slugify(input.slug) : slugify(input.name);
  const slug = await ensureUniqueSlug(base, async (s) =>
    Boolean(await PyqTopic.exists({ chapterId: input.chapterId, slug: s }))
  );

  try {
    const topic = await PyqTopic.create({
      examId: input.examId,
      syllabusId: input.syllabusId,
      subjectId: input.subjectId,
      chapterId: input.chapterId,
      parentTopicId: input.parentTopicId || undefined,
      name: input.name,
      slug,
      description: input.description,
      displayOrder: input.displayOrder,
      status: AcademicEntityStatus.ACTIVE,
      createdBy: params.adminId,
    });

    await writeAdminAuditLog({
      adminId: params.adminId,
      action: AdminAuditAction.TOPIC_CREATE,
      resourceType: 'PyqTopic',
      resourceId: topic._id,
      changes: {
        after: { chapterId: input.chapterId, name: topic.name, slug: topic.slug },
      },
      ipAddress: params.ipAddress,
      userAgent: params.userAgent,
    });

    return serializeTopic(topic.toObject());
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw ApiError.conflict('Topic slug already exists in this chapter');
    }
    throw error;
  }
}

export async function listTopics(query: ListTopicsQuery) {
  const filter: Record<string, unknown> = {};
  if (query.chapterId) {
    if (!isValidObjectId(query.chapterId)) throw ApiError.badRequest('Invalid chapterId');
    filter.chapterId = query.chapterId;
  }
  if (query.syllabusId) {
    if (!isValidObjectId(query.syllabusId)) throw ApiError.badRequest('Invalid syllabusId');
    filter.syllabusId = query.syllabusId;
  }
  if (query.examId) {
    if (!isValidObjectId(query.examId)) throw ApiError.badRequest('Invalid examId');
    filter.examId = query.examId;
  }
  if (query.subjectId) {
    if (!isValidObjectId(query.subjectId)) throw ApiError.badRequest('Invalid subjectId');
    filter.subjectId = query.subjectId;
  }
  if (query.status) filter.status = query.status;

  const items = await PyqTopic.find(filter).sort({ displayOrder: 1, name: 1 }).lean();
  return { items: items.map(serializeTopic) };
}

export async function getTopic(topicId: string) {
  const topic = await requireTopic(topicId);
  return serializeTopic(topic);
}

export async function updateTopic(
  params: AuditCtx & { topicId: string; input: UpdateTopicInput }
) {
  if (!isValidObjectId(params.topicId)) throw ApiError.badRequest('Invalid topic id');
  const topic = await PyqTopic.findById(params.topicId);
  if (!topic) throw ApiError.notFound('Topic not found');

  const input = params.input;
  if (input.parentTopicId !== undefined) {
    if (input.parentTopicId) {
      if (await wouldCreateTopicCycle(topic._id.toString(), input.parentTopicId)) {
        throw ApiError.badRequest('Circular topic hierarchy is not allowed');
      }
      const parent = await requireTopic(input.parentTopicId);
      if (parent.chapterId.toString() !== topic.chapterId.toString()) {
        throw ApiError.badRequest('Parent topic must belong to the same chapter');
      }
      topic.parentTopicId = input.parentTopicId as never;
    } else {
      topic.parentTopicId = undefined;
    }
  }
  if (input.name !== undefined) topic.name = input.name;
  if (input.description !== undefined) topic.description = input.description ?? undefined;
  if (input.displayOrder !== undefined) topic.displayOrder = input.displayOrder;
  if (input.status !== undefined) topic.status = input.status as typeof topic.status;
  if (input.slug !== undefined) {
    const slug = slugify(input.slug);
    const taken = await PyqTopic.exists({
      chapterId: topic.chapterId,
      slug,
      _id: { $ne: topic._id },
    });
    if (taken) throw ApiError.conflict('Topic slug already exists in this chapter');
    topic.slug = slug;
  }
  topic.updatedBy = params.adminId as never;

  try {
    await topic.save();
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw ApiError.conflict('Topic slug already exists in this chapter');
    }
    throw error;
  }

  await writeAdminAuditLog({
    adminId: params.adminId,
    action: AdminAuditAction.TOPIC_UPDATE,
    resourceType: 'PyqTopic',
    resourceId: topic._id,
    changes: { after: { name: topic.name, status: topic.status, slug: topic.slug } },
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
  });

  return serializeTopic(topic.toObject());
}

export async function archiveTopic(params: AuditCtx & { topicId: string }) {
  return updateTopic({
    ...params,
    input: { status: AcademicEntityStatus.INACTIVE },
  });
}

// ─── Aggregated academic structure ──────────────────────────────────────────

export async function getAcademicStructure(query: AcademicStructureQuery) {
  await requireExam(query.examId);
  const activeOnly = !query.includeInactive;
  const entityStatus = activeOnly ? AcademicEntityStatus.ACTIVE : undefined;

  const levelFilter: Record<string, unknown> = { examId: query.examId };
  const subjectFilter: Record<string, unknown> = { examId: query.examId };
  const syllabusFilter: Record<string, unknown> = { examId: query.examId };
  if (entityStatus) {
    levelFilter.status = entityStatus;
    subjectFilter.status = entityStatus;
  }
  if (query.subjectId) {
    await requireSubject(query.subjectId, query.examId);
    subjectFilter._id = query.subjectId;
    syllabusFilter.subjectId = query.subjectId;
  }
  if (query.syllabusId) {
    await requireSyllabus(query.syllabusId, query.examId);
    syllabusFilter._id = query.syllabusId;
  }
  if (activeOnly) {
    syllabusFilter.status = { $in: [SyllabusStatus.ACTIVE, SyllabusStatus.DRAFT] };
  }

  const [levels, subjects, syllabi] = await Promise.all([
    AcademicLevel.find(levelFilter).sort({ displayOrder: 1 }).lean(),
    PyqSubject.find(subjectFilter).sort({ displayOrder: 1 }).lean(),
    Syllabus.find(syllabusFilter).sort({ createdAt: -1 }).lean(),
  ]);

  const syllabusIds = syllabi.map((s) => s._id);
  const chapterFilter: Record<string, unknown> = {
    examId: query.examId,
    syllabusId: { $in: syllabusIds },
  };
  if (entityStatus) chapterFilter.status = entityStatus;

  const chapters = await PyqChapter.find(chapterFilter)
    .sort({ displayOrder: 1, chapterNumber: 1 })
    .lean();

  const chapterIds = chapters.map((c) => c._id);
  const topicFilter: Record<string, unknown> = {
    examId: query.examId,
    chapterId: { $in: chapterIds },
  };
  if (entityStatus) topicFilter.status = entityStatus;

  const topics = await PyqTopic.find(topicFilter).sort({ displayOrder: 1 }).lean();

  const topicsByChapter = new Map<string, ReturnType<typeof serializeTopic>[]>();
  for (const topic of topics) {
    const key = topic.chapterId.toString();
    const list = topicsByChapter.get(key) ?? [];
    list.push(serializeTopic(topic));
    topicsByChapter.set(key, list);
  }

  const chaptersBySyllabus = new Map<
    string,
    Array<ReturnType<typeof serializeChapter> & { topics: ReturnType<typeof serializeTopic>[] }>
  >();
  for (const chapter of chapters) {
    const key = chapter.syllabusId.toString();
    const list = chaptersBySyllabus.get(key) ?? [];
    list.push({
      ...serializeChapter(chapter),
      topics: topicsByChapter.get(chapter._id.toString()) ?? [],
    });
    chaptersBySyllabus.set(key, list);
  }

  return {
    examId: query.examId,
    academicLevels: levels.map(serializeAcademicLevel),
    subjects: subjects.map(serializeSubject),
    syllabi: syllabi.map((s) => ({
      ...serializeSyllabus(s),
      chapters: chaptersBySyllabus.get(s._id.toString()) ?? [],
    })),
  };
}
