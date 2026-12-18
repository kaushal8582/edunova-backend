import { Types } from 'mongoose';
import { AcademicEntityStatus } from '../../../constants/pyq.constants';
import { ApiError } from '../../../utils/ApiError';
import { isValidObjectId } from '../../../utils/mongo';
import { slugify } from '../../../utils/slug';
import {
  AcademicLevel,
  AcademicSession,
  EducationCategory,
  ExamAuthority,
  Institution,
  Program,
  PyqSubject,
} from '../models';
import { ensureDefaultEducationCategories } from '../migrations/migrate-pyq-v2';
import { serializeAcademicLevel, serializeSubject } from '../utils/serializers';

type AdminCtx = { adminId: string };

function isDuplicateKey(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { code?: number }).code === 11000;
}

function assertObjectId(id: string, field: string) {
  if (!isValidObjectId(id)) throw ApiError.badRequest(`Invalid ${field}`);
}

function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function makeCode(name: string, provided?: string): string {
  const raw = (provided && provided.trim()) || name;
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60) || 'CODE';
}

// ─── Serializers ────────────────────────────────────────────────────────────

function serializeCategory(doc: {
  _id: Types.ObjectId;
  name: string;
  label: string;
  description?: string;
  status: string;
  sortOrder: number;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: doc._id.toString(),
    name: doc.name,
    label: doc.label,
    description: doc.description ?? null,
    status: doc.status,
    sortOrder: doc.sortOrder,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

function serializeAuthority(doc: {
  _id: Types.ObjectId;
  name: string;
  shortName: string;
  type: string;
  educationCategoryId?: Types.ObjectId;
  country: string;
  state?: string;
  description?: string;
  status: string;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: doc._id.toString(),
    name: doc.name,
    shortName: doc.shortName,
    type: doc.type,
    educationCategoryId: doc.educationCategoryId?.toString() ?? null,
    country: doc.country,
    state: doc.state ?? null,
    description: doc.description ?? null,
    status: doc.status,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

function serializeInstitution(doc: {
  _id: Types.ObjectId;
  name: string;
  shortName?: string;
  institutionType: string;
  affiliatedAuthorityId?: Types.ObjectId;
  universityId?: Types.ObjectId;
  address?: string;
  city?: string;
  state?: string;
  country: string;
  status: string;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: doc._id.toString(),
    name: doc.name,
    shortName: doc.shortName ?? null,
    institutionType: doc.institutionType,
    affiliatedAuthorityId: doc.affiliatedAuthorityId?.toString() ?? null,
    universityId: doc.universityId?.toString() ?? null,
    address: doc.address ?? null,
    city: doc.city ?? null,
    state: doc.state ?? null,
    country: doc.country,
    status: doc.status,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

function serializeProgram(doc: {
  _id: Types.ObjectId;
  name: string;
  shortName: string;
  programType: string;
  durationYears?: number;
  educationCategoryId: Types.ObjectId;
  authorityId?: Types.ObjectId;
  description?: string;
  status: string;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: doc._id.toString(),
    name: doc.name,
    shortName: doc.shortName,
    programType: doc.programType,
    durationYears: doc.durationYears ?? null,
    educationCategoryId: doc.educationCategoryId.toString(),
    authorityId: doc.authorityId?.toString() ?? null,
    description: doc.description ?? null,
    status: doc.status,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

function serializeSession(doc: {
  _id: Types.ObjectId;
  name: string;
  startYear: number;
  endYear: number;
  educationCategoryId: Types.ObjectId;
  programId?: Types.ObjectId;
  status: string;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: doc._id.toString(),
    name: doc.name,
    startYear: doc.startYear,
    endYear: doc.endYear,
    educationCategoryId: doc.educationCategoryId.toString(),
    programId: doc.programId?.toString() ?? null,
    status: doc.status,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

// ─── Education Categories ───────────────────────────────────────────────────

export async function listEducationCategories(query: { status?: string; search?: string }) {
  const count = await EducationCategory.countDocuments();
  if (count === 0) {
    await ensureDefaultEducationCategories();
  }
  const filter: Record<string, unknown> = {};
  if (query.status) filter.status = query.status;
  if (query.search) {
    const rx = new RegExp(escapeRegex(query.search), 'i');
    filter.$or = [{ name: rx }, { label: rx }];
  }
  const items = await EducationCategory.find(filter).sort({ sortOrder: 1, name: 1 }).lean();
  const serialized = items.map(serializeCategory);
  return {
    items: serialized,
    pagination: {
      page: 1,
      limit: Math.max(serialized.length, 20),
      total: serialized.length,
      totalPages: 1,
    },
  };
}

export async function getEducationCategory(id: string) {
  assertObjectId(id, 'id');
  const doc = await EducationCategory.findById(id).lean();
  if (!doc) throw ApiError.notFound('Education category not found');
  return serializeCategory(doc);
}

export async function createEducationCategory(
  ctx: AdminCtx,
  input: { name: string; label: string; description?: string; sortOrder?: number }
) {
  try {
    const doc = await EducationCategory.create({
      name: input.name as never,
      label: input.label,
      description: input.description,
      sortOrder: input.sortOrder ?? 0,
      status: AcademicEntityStatus.ACTIVE,
      createdBy: ctx.adminId as never,
    });
    return serializeCategory(doc.toObject());
  } catch (err) {
    if (isDuplicateKey(err)) throw ApiError.conflict('Education category already exists');
    throw err;
  }
}

export async function updateEducationCategory(
  ctx: AdminCtx,
  id: string,
  input: Partial<{ label: string; description: string; sortOrder: number; status: string }>
) {
  assertObjectId(id, 'id');
  const doc = await EducationCategory.findByIdAndUpdate(
    id,
    { $set: { ...input, updatedBy: ctx.adminId } },
    { returnDocument: 'after' }
  ).lean();
  if (!doc) throw ApiError.notFound('Education category not found');
  return serializeCategory(doc);
}

export async function setEducationCategoryStatus(
  ctx: AdminCtx,
  id: string,
  status: AcademicEntityStatus
) {
  return updateEducationCategory(ctx, id, { status });
}

// ─── Exam Authorities ───────────────────────────────────────────────────────

export async function listExamAuthorities(query: {
  page: number;
  limit: number;
  search?: string;
  type?: string;
  educationCategoryId?: string;
  status?: string;
}) {
  const filter: Record<string, unknown> = {};
  if (query.type) filter.type = query.type;
  if (query.status) filter.status = query.status;
  if (query.educationCategoryId) {
    assertObjectId(query.educationCategoryId, 'educationCategoryId');
    filter.educationCategoryId = query.educationCategoryId;
  }
  if (query.search) {
    const rx = new RegExp(escapeRegex(query.search), 'i');
    filter.$or = [{ name: rx }, { shortName: rx }, { state: rx }];
  }
  const skip = (query.page - 1) * query.limit;
  const [items, total] = await Promise.all([
    ExamAuthority.find(filter).sort({ name: 1 }).skip(skip).limit(query.limit).lean(),
    ExamAuthority.countDocuments(filter),
  ]);
  return {
    items: items.map(serializeAuthority),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

export async function getExamAuthority(id: string) {
  assertObjectId(id, 'id');
  const doc = await ExamAuthority.findById(id).lean();
  if (!doc) throw ApiError.notFound('Exam authority not found');
  return serializeAuthority(doc);
}

export async function createExamAuthority(
  ctx: AdminCtx,
  input: {
    name: string;
    shortName: string;
    type: string;
    educationCategoryId?: string;
    country?: string;
    state?: string;
    description?: string;
  }
) {
  if (input.educationCategoryId) {
    assertObjectId(input.educationCategoryId, 'educationCategoryId');
    const exists = await EducationCategory.exists({ _id: input.educationCategoryId });
    if (!exists) throw ApiError.badRequest('Education category not found');
  }
  try {
    const doc = await ExamAuthority.create({
      name: input.name,
      shortName: input.shortName.trim().toUpperCase(),
      type: input.type as never,
      educationCategoryId: input.educationCategoryId ? new Types.ObjectId(input.educationCategoryId) : undefined,
      country: input.country ?? 'India',
      state: input.state,
      description: input.description,
      status: AcademicEntityStatus.ACTIVE,
      createdBy: new Types.ObjectId(ctx.adminId),
    });
    return serializeAuthority(doc.toObject());
  } catch (err) {
    if (isDuplicateKey(err)) {
      throw ApiError.conflict('Exam authority with this shortName and type already exists');
    }
    throw err;
  }
}

export async function updateExamAuthority(
  ctx: AdminCtx,
  id: string,
  input: Record<string, unknown>
) {
  assertObjectId(id, 'id');
  if (typeof input.educationCategoryId === 'string') {
    assertObjectId(input.educationCategoryId, 'educationCategoryId');
    const exists = await EducationCategory.exists({ _id: input.educationCategoryId });
    if (!exists) throw ApiError.badRequest('Education category not found');
  }
  const update: Record<string, unknown> = { ...input, updatedBy: ctx.adminId };
  if (typeof input.shortName === 'string') {
    update.shortName = input.shortName.trim().toUpperCase();
  }
  if (input.educationCategoryId === null) {
    delete update.educationCategoryId;
  }
  try {
    const doc = await ExamAuthority.findByIdAndUpdate(
      id,
      {
        $set: update,
        ...(input.educationCategoryId === null ? { $unset: { educationCategoryId: '' } } : {}),
      },
      { returnDocument: 'after' }
    ).lean();
    if (!doc) throw ApiError.notFound('Exam authority not found');
    return serializeAuthority(doc);
  } catch (err) {
    if (isDuplicateKey(err)) {
      throw ApiError.conflict('Exam authority with this shortName and type already exists');
    }
    throw err;
  }
}

// ─── Institutions ───────────────────────────────────────────────────────────

export async function listInstitutions(query: {
  page: number;
  limit: number;
  search?: string;
  institutionType?: string;
  affiliatedAuthorityId?: string;
  universityId?: string;
  status?: string;
}) {
  const filter: Record<string, unknown> = {};
  if (query.institutionType) filter.institutionType = query.institutionType;
  if (query.status) filter.status = query.status;
  if (query.affiliatedAuthorityId) {
    assertObjectId(query.affiliatedAuthorityId, 'affiliatedAuthorityId');
    filter.affiliatedAuthorityId = query.affiliatedAuthorityId;
  }
  if (query.universityId) {
    assertObjectId(query.universityId, 'universityId');
    filter.universityId = query.universityId;
  }
  if (query.search) {
    const rx = new RegExp(escapeRegex(query.search), 'i');
    filter.$or = [{ name: rx }, { shortName: rx }, { city: rx }, { state: rx }];
  }
  const skip = (query.page - 1) * query.limit;
  const [items, total] = await Promise.all([
    Institution.find(filter).sort({ name: 1 }).skip(skip).limit(query.limit).lean(),
    Institution.countDocuments(filter),
  ]);
  return {
    items: items.map(serializeInstitution),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

export async function getInstitution(id: string) {
  assertObjectId(id, 'id');
  const doc = await Institution.findById(id).lean();
  if (!doc) throw ApiError.notFound('Institution not found');
  return serializeInstitution(doc);
}

export async function createInstitution(ctx: AdminCtx, input: Record<string, unknown>) {
  if (typeof input.affiliatedAuthorityId === 'string') {
    assertObjectId(input.affiliatedAuthorityId, 'affiliatedAuthorityId');
    const exists = await ExamAuthority.exists({ _id: input.affiliatedAuthorityId });
    if (!exists) throw ApiError.badRequest('Affiliated authority not found');
  }
  if (typeof input.universityId === 'string') {
    assertObjectId(input.universityId, 'universityId');
    const exists = await Institution.exists({ _id: input.universityId });
    if (!exists) throw ApiError.badRequest('Parent university institution not found');
  }
  try {
    const doc = await Institution.create({
      ...input,
      status: AcademicEntityStatus.ACTIVE,
      createdBy: ctx.adminId,
    });
    return serializeInstitution(doc.toObject());
  } catch (err) {
    if (isDuplicateKey(err)) {
      throw ApiError.conflict('Institution with this name and affiliation already exists');
    }
    throw err;
  }
}

export async function updateInstitution(
  ctx: AdminCtx,
  id: string,
  input: Record<string, unknown>
) {
  assertObjectId(id, 'id');
  if (typeof input.affiliatedAuthorityId === 'string') {
    assertObjectId(input.affiliatedAuthorityId, 'affiliatedAuthorityId');
    const exists = await ExamAuthority.exists({ _id: input.affiliatedAuthorityId });
    if (!exists) throw ApiError.badRequest('Affiliated authority not found');
  }
  if (typeof input.universityId === 'string') {
    assertObjectId(input.universityId, 'universityId');
    if (input.universityId === id) {
      throw ApiError.badRequest('Institution cannot reference itself as parent university');
    }
    const exists = await Institution.exists({ _id: input.universityId });
    if (!exists) throw ApiError.badRequest('Parent university institution not found');
  }

  const $set: Record<string, unknown> = { updatedBy: ctx.adminId };
  const $unset: Record<string, string> = {};
  for (const [k, v] of Object.entries(input)) {
    if (v === null) $unset[k] = '';
    else if (v !== undefined) $set[k] = v;
  }

  try {
    const doc = await Institution.findByIdAndUpdate(
      id,
      { $set, ...(Object.keys($unset).length ? { $unset } : {}) },
      { returnDocument: 'after' }
    ).lean();
    if (!doc) throw ApiError.notFound('Institution not found');
    return serializeInstitution(doc);
  } catch (err) {
    if (isDuplicateKey(err)) {
      throw ApiError.conflict('Institution with this name and affiliation already exists');
    }
    throw err;
  }
}

// ─── Programs ───────────────────────────────────────────────────────────────

export async function listPrograms(query: {
  page: number;
  limit: number;
  search?: string;
  educationCategoryId?: string;
  authorityId?: string;
  programType?: string;
  status?: string;
}) {
  const filter: Record<string, unknown> = {};
  if (query.status) filter.status = query.status;
  if (query.programType) filter.programType = query.programType;
  if (query.educationCategoryId) {
    assertObjectId(query.educationCategoryId, 'educationCategoryId');
    filter.educationCategoryId = query.educationCategoryId;
  }
  if (query.authorityId) {
    assertObjectId(query.authorityId, 'authorityId');
    filter.authorityId = query.authorityId;
  }
  if (query.search) {
    const rx = new RegExp(escapeRegex(query.search), 'i');
    filter.$or = [{ name: rx }, { shortName: rx }];
  }
  const skip = (query.page - 1) * query.limit;
  const [items, total] = await Promise.all([
    Program.find(filter).sort({ name: 1 }).skip(skip).limit(query.limit).lean(),
    Program.countDocuments(filter),
  ]);
  return {
    items: items.map(serializeProgram),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

export async function getProgram(id: string) {
  assertObjectId(id, 'id');
  const doc = await Program.findById(id).lean();
  if (!doc) throw ApiError.notFound('Program not found');
  return serializeProgram(doc);
}

export async function createProgram(ctx: AdminCtx, input: Record<string, unknown>) {
  const catId = String(input.educationCategoryId ?? '');
  assertObjectId(catId, 'educationCategoryId');
  const catExists = await EducationCategory.exists({ _id: catId });
  if (!catExists) throw ApiError.badRequest('Education category not found');

  if (typeof input.authorityId === 'string') {
    assertObjectId(input.authorityId, 'authorityId');
    const auth = await ExamAuthority.findById(input.authorityId).lean();
    if (!auth) throw ApiError.badRequest('Exam authority not found');
    if (auth.educationCategoryId && auth.educationCategoryId.toString() !== catId) {
      throw ApiError.badRequest('Authority does not belong to the selected education category');
    }
  }

  try {
    const doc = await Program.create({
      ...input,
      shortName: String(input.shortName).trim().toUpperCase(),
      status: AcademicEntityStatus.ACTIVE,
      createdBy: ctx.adminId,
    });
    return serializeProgram(doc.toObject());
  } catch (err) {
    if (isDuplicateKey(err)) {
      throw ApiError.conflict('Program with this shortName already exists in this scope');
    }
    throw err;
  }
}

export async function updateProgram(
  ctx: AdminCtx,
  id: string,
  input: Record<string, unknown>
) {
  assertObjectId(id, 'id');
  const existing = await Program.findById(id).lean();
  if (!existing) throw ApiError.notFound('Program not found');

  const targetCatId =
    typeof input.educationCategoryId === 'string'
      ? input.educationCategoryId
      : existing.educationCategoryId.toString();

  if (typeof input.educationCategoryId === 'string') {
    assertObjectId(input.educationCategoryId, 'educationCategoryId');
    if (!(await EducationCategory.exists({ _id: input.educationCategoryId }))) {
      throw ApiError.badRequest('Education category not found');
    }
  }
  if (typeof input.authorityId === 'string') {
    assertObjectId(input.authorityId, 'authorityId');
    const auth = await ExamAuthority.findById(input.authorityId).lean();
    if (!auth) throw ApiError.badRequest('Exam authority not found');
    if (auth.educationCategoryId && auth.educationCategoryId.toString() !== targetCatId) {
      throw ApiError.badRequest('Authority does not belong to the selected education category');
    }
  }

  const $set: Record<string, unknown> = { updatedBy: ctx.adminId };
  const $unset: Record<string, string> = {};
  for (const [k, v] of Object.entries(input)) {
    if (v === null) $unset[k] = '';
    else if (v !== undefined) $set[k] = k === 'shortName' ? String(v).trim().toUpperCase() : v;
  }

  try {
    const doc = await Program.findByIdAndUpdate(
      id,
      { $set, ...(Object.keys($unset).length ? { $unset } : {}) },
      { returnDocument: 'after' }
    ).lean();
    return serializeProgram(doc!);
  } catch (err) {
    if (isDuplicateKey(err)) {
      throw ApiError.conflict('Program with this shortName already exists in this scope');
    }
    throw err;
  }
}

// ─── Academic Levels (v2 + legacy) ──────────────────────────────────────────

export async function listAcademicLevelsV2(query: {
  page: number;
  limit: number;
  search?: string;
  examId?: string;
  educationCategoryId?: string;
  authorityId?: string;
  programId?: string;
  levelType?: string;
  status?: string;
}) {
  const filter: Record<string, unknown> = {};
  if (query.status) filter.status = query.status;
  if (query.levelType) filter.levelType = query.levelType;
  if (query.examId) {
    assertObjectId(query.examId, 'examId');
    filter.examId = query.examId;
  }
  if (query.educationCategoryId) {
    assertObjectId(query.educationCategoryId, 'educationCategoryId');
    filter.educationCategoryId = query.educationCategoryId;
  }
  if (query.authorityId) {
    assertObjectId(query.authorityId, 'authorityId');
    filter.authorityId = query.authorityId;
  }
  if (query.programId) {
    assertObjectId(query.programId, 'programId');
    filter.programId = query.programId;
  }
  if (query.search) {
    const rx = new RegExp(escapeRegex(query.search), 'i');
    filter.$or = [{ name: rx }, { code: rx }];
  }
  const skip = (query.page - 1) * query.limit;
  const [items, total] = await Promise.all([
    AcademicLevel.find(filter)
      .sort({ sortOrder: 1, displayOrder: 1, name: 1 })
      .skip(skip)
      .limit(query.limit)
      .lean(),
    AcademicLevel.countDocuments(filter),
  ]);
  return {
    items: items.map(serializeAcademicLevel),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

export async function createAcademicLevelV2(ctx: AdminCtx, input: Record<string, unknown>) {
  const catId = typeof input.educationCategoryId === 'string' ? input.educationCategoryId : undefined;
  if (catId) {
    assertObjectId(catId, 'educationCategoryId');
    if (!(await EducationCategory.exists({ _id: catId }))) {
      throw ApiError.badRequest('Education category not found');
    }
  }
  if (typeof input.authorityId === 'string') {
    assertObjectId(input.authorityId, 'authorityId');
    const auth = await ExamAuthority.findById(input.authorityId).lean();
    if (!auth) throw ApiError.badRequest('Exam authority not found');
    if (catId && auth.educationCategoryId && auth.educationCategoryId.toString() !== catId) {
      throw ApiError.badRequest('Authority does not belong to the selected category');
    }
  }
  if (typeof input.programId === 'string') {
    assertObjectId(input.programId, 'programId');
    const prog = await Program.findById(input.programId).lean();
    if (!prog) throw ApiError.badRequest('Program not found');
    if (catId && prog.educationCategoryId.toString() !== catId) {
      throw ApiError.badRequest('Program does not belong to the selected category');
    }
  }
  if (typeof input.parentLevelId === 'string') {
    assertObjectId(input.parentLevelId, 'parentLevelId');
    if (!(await AcademicLevel.exists({ _id: input.parentLevelId }))) {
      throw ApiError.badRequest('Parent academic level not found');
    }
  }

  const order = Number(input.sortOrder ?? input.displayOrder ?? 0);
  const code = makeCode(String(input.name), typeof input.code === 'string' ? input.code : undefined);

  try {
    const doc = await AcademicLevel.create({
      ...input,
      code,
      sortOrder: order,
      displayOrder: order,
      status: AcademicEntityStatus.ACTIVE,
      createdBy: ctx.adminId,
    });
    return serializeAcademicLevel(doc.toObject());
  } catch (err) {
    if (isDuplicateKey(err)) {
      throw ApiError.conflict('Academic level with this code already exists in this scope');
    }
    throw err;
  }
}

export async function updateAcademicLevelV2(
  ctx: AdminCtx,
  id: string,
  input: Record<string, unknown>
) {
  assertObjectId(id, 'id');
  const $set: Record<string, unknown> = { updatedBy: ctx.adminId };
  const $unset: Record<string, string> = {};
  for (const [k, v] of Object.entries(input)) {
    if (v === null) $unset[k] = '';
    else if (v !== undefined) {
      if (k === 'code') $set.code = String(v).trim().toUpperCase();
      else $set[k] = v;
    }
  }
  if ($set.sortOrder !== undefined && $set.displayOrder === undefined) {
    $set.displayOrder = $set.sortOrder;
  } else if ($set.displayOrder !== undefined && $set.sortOrder === undefined) {
    $set.sortOrder = $set.displayOrder;
  }

  try {
    const doc = await AcademicLevel.findByIdAndUpdate(
      id,
      { $set, ...(Object.keys($unset).length ? { $unset } : {}) },
      { returnDocument: 'after' }
    ).lean();
    if (!doc) throw ApiError.notFound('Academic level not found');
    return serializeAcademicLevel(doc);
  } catch (err) {
    if (isDuplicateKey(err)) {
      throw ApiError.conflict('Academic level with this code already exists in this scope');
    }
    throw err;
  }
}

// ─── Academic Sessions ──────────────────────────────────────────────────────

export async function listAcademicSessions(query: {
  page: number;
  limit: number;
  search?: string;
  educationCategoryId?: string;
  programId?: string;
  status?: string;
}) {
  const filter: Record<string, unknown> = {};
  if (query.status) filter.status = query.status;
  if (query.educationCategoryId) {
    assertObjectId(query.educationCategoryId, 'educationCategoryId');
    filter.educationCategoryId = query.educationCategoryId;
  }
  if (query.programId) {
    assertObjectId(query.programId, 'programId');
    filter.programId = query.programId;
  }
  if (query.search) {
    filter.name = new RegExp(escapeRegex(query.search), 'i');
  }
  const skip = (query.page - 1) * query.limit;
  const [items, total] = await Promise.all([
    AcademicSession.find(filter)
      .sort({ startYear: -1, name: -1 })
      .skip(skip)
      .limit(query.limit)
      .lean(),
    AcademicSession.countDocuments(filter),
  ]);
  return {
    items: items.map(serializeSession),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

export async function getAcademicSession(id: string) {
  assertObjectId(id, 'id');
  const doc = await AcademicSession.findById(id).lean();
  if (!doc) throw ApiError.notFound('Academic session not found');
  return serializeSession(doc);
}

export async function createAcademicSession(ctx: AdminCtx, input: Record<string, unknown>) {
  const catId = String(input.educationCategoryId ?? '');
  assertObjectId(catId, 'educationCategoryId');
  if (!(await EducationCategory.exists({ _id: catId }))) {
    throw ApiError.badRequest('Education category not found');
  }
  if (typeof input.programId === 'string') {
    assertObjectId(input.programId, 'programId');
    const prog = await Program.findById(input.programId).lean();
    if (!prog) throw ApiError.badRequest('Program not found');
    if (prog.educationCategoryId.toString() !== catId) {
      throw ApiError.badRequest('Program does not belong to the selected education category');
    }
  }
  try {
    const doc = await AcademicSession.create({
      ...input,
      status: AcademicEntityStatus.ACTIVE,
      createdBy: ctx.adminId,
    });
    return serializeSession(doc.toObject());
  } catch (err) {
    if (isDuplicateKey(err)) {
      throw ApiError.conflict('Academic session already exists for this scope');
    }
    throw err;
  }
}

export async function updateAcademicSession(
  ctx: AdminCtx,
  id: string,
  input: Record<string, unknown>
) {
  assertObjectId(id, 'id');
  const existing = await AcademicSession.findById(id).lean();
  if (!existing) throw ApiError.notFound('Academic session not found');

  const startYear = Number(input.startYear ?? existing.startYear);
  const endYear = Number(input.endYear ?? existing.endYear);
  if (endYear < startYear) {
    throw ApiError.badRequest('endYear must be greater than or equal to startYear');
  }

  const $set: Record<string, unknown> = { updatedBy: ctx.adminId };
  const $unset: Record<string, string> = {};
  for (const [k, v] of Object.entries(input)) {
    if (v === null) $unset[k] = '';
    else if (v !== undefined) $set[k] = v;
  }

  try {
    const doc = await AcademicSession.findByIdAndUpdate(
      id,
      { $set, ...(Object.keys($unset).length ? { $unset } : {}) },
      { returnDocument: 'after' }
    ).lean();
    return serializeSession(doc!);
  } catch (err) {
    if (isDuplicateKey(err)) {
      throw ApiError.conflict('Academic session already exists for this scope');
    }
    throw err;
  }
}

// ─── Subjects (v2 + legacy) ─────────────────────────────────────────────────

export async function listSubjectsV2(query: {
  page: number;
  limit: number;
  search?: string;
  examId?: string;
  educationCategoryId?: string;
  authorityId?: string;
  programId?: string;
  academicLevelId?: string;
  stream?: string;
  status?: string;
}) {
  const filter: Record<string, unknown> = {};
  if (query.status) filter.status = query.status;
  if (query.examId) {
    assertObjectId(query.examId, 'examId');
    filter.examId = query.examId;
  }
  if (query.educationCategoryId) {
    assertObjectId(query.educationCategoryId, 'educationCategoryId');
    filter.educationCategoryId = query.educationCategoryId;
  }
  if (query.authorityId) {
    assertObjectId(query.authorityId, 'authorityId');
    filter.authorityId = query.authorityId;
  }
  if (query.programId) {
    assertObjectId(query.programId, 'programId');
    filter.programId = query.programId;
  }
  if (query.academicLevelId) {
    assertObjectId(query.academicLevelId, 'academicLevelId');
    filter.academicLevelId = query.academicLevelId;
  }
  if (query.stream) filter.stream = new RegExp(`^${escapeRegex(query.stream)}$`, 'i');
  if (query.search) {
    const rx = new RegExp(escapeRegex(query.search), 'i');
    filter.$or = [{ name: rx }, { code: rx }, { stream: rx }];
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

export async function createSubjectV2(ctx: AdminCtx, input: Record<string, unknown>) {
  const catId = typeof input.educationCategoryId === 'string' ? input.educationCategoryId : undefined;
  if (catId) {
    assertObjectId(catId, 'educationCategoryId');
    if (!(await EducationCategory.exists({ _id: catId }))) {
      throw ApiError.badRequest('Education category not found');
    }
  }
  if (typeof input.authorityId === 'string') {
    assertObjectId(input.authorityId, 'authorityId');
    const auth = await ExamAuthority.findById(input.authorityId).lean();
    if (!auth) throw ApiError.badRequest('Exam authority not found');
    if (catId && auth.educationCategoryId && auth.educationCategoryId.toString() !== catId) {
      throw ApiError.badRequest('Authority does not belong to the selected category');
    }
  }
  if (typeof input.programId === 'string') {
    assertObjectId(input.programId, 'programId');
    const prog = await Program.findById(input.programId).lean();
    if (!prog) throw ApiError.badRequest('Program not found');
    if (catId && prog.educationCategoryId.toString() !== catId) {
      throw ApiError.badRequest('Program does not belong to the selected category');
    }
  }
  if (typeof input.academicLevelId === 'string') {
    assertObjectId(input.academicLevelId, 'academicLevelId');
    const lvl = await AcademicLevel.findById(input.academicLevelId).lean();
    if (!lvl) throw ApiError.badRequest('Academic level not found');
    if (catId && lvl.educationCategoryId && lvl.educationCategoryId.toString() !== catId) {
      throw ApiError.badRequest('Academic level does not belong to the selected category');
    }
    if (
      typeof input.programId === 'string' &&
      lvl.programId &&
      lvl.programId.toString() !== input.programId
    ) {
      throw ApiError.badRequest('Academic level does not belong to the selected program');
    }
  }

  const name = String(input.name).trim();
  const code = makeCode(name, typeof input.code === 'string' ? input.code : undefined);
  const slug =
    typeof input.slug === 'string' && input.slug.trim()
      ? slugify(input.slug)
      : slugify(`${name}-${code}`);

  try {
    const doc = await PyqSubject.create({
      ...input,
      name,
      code,
      slug,
      status: AcademicEntityStatus.ACTIVE,
      createdBy: ctx.adminId,
    });
    return serializeSubject(doc.toObject());
  } catch (err) {
    if (isDuplicateKey(err)) {
      throw ApiError.conflict('Subject with this code already exists in this academic scope');
    }
    throw err;
  }
}

export async function updateSubjectV2(
  ctx: AdminCtx,
  id: string,
  input: Record<string, unknown>
) {
  assertObjectId(id, 'id');
  const existing = await PyqSubject.findById(id).lean();
  if (!existing) throw ApiError.notFound('Subject not found');

  const $set: Record<string, unknown> = { updatedBy: ctx.adminId };
  const $unset: Record<string, string> = {};
  for (const [k, v] of Object.entries(input)) {
    if (v === null) $unset[k] = '';
    else if (v !== undefined) {
      $set[k] = k === 'code' ? String(v).trim().toUpperCase() : v;
    }
  }

  try {
    const doc = await PyqSubject.findByIdAndUpdate(
      id,
      { $set, ...(Object.keys($unset).length ? { $unset } : {}) },
      { returnDocument: 'after' }
    ).lean();
    return serializeSubject(doc!);
  } catch (err) {
    if (isDuplicateKey(err)) {
      throw ApiError.conflict('Subject with this code already exists in this academic scope');
    }
    throw err;
  }
}
