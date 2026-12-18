import type { Request } from 'express';
import { AcademicEntityStatus } from '../../../constants/pyq.constants';
import { asyncHandler } from '../../../utils/asyncHandler';
import { sendSuccess } from '../../../utils/ApiResponse';
import * as svc from '../services/admin-academic-v2.service';

const ctx = (req: Request) => ({ adminId: req.user!.id });

// ─── Education Categories ───────────────────────────────────────────────────

export const listCategories = asyncHandler(async (req, res) => {
  const data = await svc.listEducationCategories(req.query as { status?: string; search?: string });
  return sendSuccess(res, 200, 'Education categories retrieved', data);
});

export const getCategory = asyncHandler(async (req, res) => {
  const data = await svc.getEducationCategory(String(req.params.id));
  return sendSuccess(res, 200, 'Education category retrieved', data);
});

export const createCategory = asyncHandler(async (req, res) => {
  const data = await svc.createEducationCategory(ctx(req), req.body);
  return sendSuccess(res, 201, 'Education category created', data);
});

export const updateCategory = asyncHandler(async (req, res) => {
  const data = await svc.updateEducationCategory(ctx(req), String(req.params.id), req.body);
  return sendSuccess(res, 200, 'Education category updated', data);
});

export const archiveCategory = asyncHandler(async (req, res) => {
  const data = await svc.setEducationCategoryStatus(
    ctx(req),
    String(req.params.id),
    AcademicEntityStatus.INACTIVE
  );
  return sendSuccess(res, 200, 'Education category archived', data);
});

export const activateCategory = asyncHandler(async (req, res) => {
  const data = await svc.setEducationCategoryStatus(
    ctx(req),
    String(req.params.id),
    AcademicEntityStatus.ACTIVE
  );
  return sendSuccess(res, 200, 'Education category activated', data);
});

// ─── Exam Authorities ───────────────────────────────────────────────────────

export const listAuthorities = asyncHandler(async (req, res) => {
  const data = await svc.listExamAuthorities(req.query as never);
  return sendSuccess(res, 200, 'Exam authorities retrieved', data);
});

export const getAuthority = asyncHandler(async (req, res) => {
  const data = await svc.getExamAuthority(String(req.params.id));
  return sendSuccess(res, 200, 'Exam authority retrieved', data);
});

export const createAuthority = asyncHandler(async (req, res) => {
  const data = await svc.createExamAuthority(ctx(req), req.body);
  return sendSuccess(res, 201, 'Exam authority created', data);
});

export const updateAuthority = asyncHandler(async (req, res) => {
  const data = await svc.updateExamAuthority(ctx(req), String(req.params.id), req.body);
  return sendSuccess(res, 200, 'Exam authority updated', data);
});

export const archiveAuthority = asyncHandler(async (req, res) => {
  const data = await svc.updateExamAuthority(ctx(req), String(req.params.id), {
    status: AcademicEntityStatus.INACTIVE,
  });
  return sendSuccess(res, 200, 'Exam authority archived', data);
});

export const activateAuthority = asyncHandler(async (req, res) => {
  const data = await svc.updateExamAuthority(ctx(req), String(req.params.id), {
    status: AcademicEntityStatus.ACTIVE,
  });
  return sendSuccess(res, 200, 'Exam authority activated', data);
});

// ─── Institutions ───────────────────────────────────────────────────────────

export const listInstitutions = asyncHandler(async (req, res) => {
  const data = await svc.listInstitutions(req.query as never);
  return sendSuccess(res, 200, 'Institutions retrieved', data);
});

export const getInstitution = asyncHandler(async (req, res) => {
  const data = await svc.getInstitution(String(req.params.id));
  return sendSuccess(res, 200, 'Institution retrieved', data);
});

export const createInstitution = asyncHandler(async (req, res) => {
  const data = await svc.createInstitution(ctx(req), req.body);
  return sendSuccess(res, 201, 'Institution created', data);
});

export const updateInstitution = asyncHandler(async (req, res) => {
  const data = await svc.updateInstitution(ctx(req), String(req.params.id), req.body);
  return sendSuccess(res, 200, 'Institution updated', data);
});

export const archiveInstitution = asyncHandler(async (req, res) => {
  const data = await svc.updateInstitution(ctx(req), String(req.params.id), {
    status: AcademicEntityStatus.INACTIVE,
  });
  return sendSuccess(res, 200, 'Institution archived', data);
});

export const activateInstitution = asyncHandler(async (req, res) => {
  const data = await svc.updateInstitution(ctx(req), String(req.params.id), {
    status: AcademicEntityStatus.ACTIVE,
  });
  return sendSuccess(res, 200, 'Institution activated', data);
});

// ─── Programs ───────────────────────────────────────────────────────────────

export const listPrograms = asyncHandler(async (req, res) => {
  const data = await svc.listPrograms(req.query as never);
  return sendSuccess(res, 200, 'Programs retrieved', data);
});

export const getProgram = asyncHandler(async (req, res) => {
  const data = await svc.getProgram(String(req.params.id));
  return sendSuccess(res, 200, 'Program retrieved', data);
});

export const createProgram = asyncHandler(async (req, res) => {
  const data = await svc.createProgram(ctx(req), req.body);
  return sendSuccess(res, 201, 'Program created', data);
});

export const updateProgram = asyncHandler(async (req, res) => {
  const data = await svc.updateProgram(ctx(req), String(req.params.id), req.body);
  return sendSuccess(res, 200, 'Program updated', data);
});

export const archiveProgram = asyncHandler(async (req, res) => {
  const data = await svc.updateProgram(ctx(req), String(req.params.id), {
    status: AcademicEntityStatus.INACTIVE,
  });
  return sendSuccess(res, 200, 'Program archived', data);
});

export const activateProgram = asyncHandler(async (req, res) => {
  const data = await svc.updateProgram(ctx(req), String(req.params.id), {
    status: AcademicEntityStatus.ACTIVE,
  });
  return sendSuccess(res, 200, 'Program activated', data);
});

// ─── Academic Levels ────────────────────────────────────────────────────────

export const listLevels = asyncHandler(async (req, res) => {
  const data = await svc.listAcademicLevelsV2(req.query as never);
  return sendSuccess(res, 200, 'Academic levels retrieved', data);
});

export const createLevel = asyncHandler(async (req, res) => {
  const data = await svc.createAcademicLevelV2(ctx(req), req.body);
  return sendSuccess(res, 201, 'Academic level created', data);
});

export const updateLevel = asyncHandler(async (req, res) => {
  const data = await svc.updateAcademicLevelV2(ctx(req), String(req.params.id), req.body);
  return sendSuccess(res, 200, 'Academic level updated', data);
});

export const archiveLevel = asyncHandler(async (req, res) => {
  const data = await svc.updateAcademicLevelV2(ctx(req), String(req.params.id), {
    status: AcademicEntityStatus.INACTIVE,
  });
  return sendSuccess(res, 200, 'Academic level archived', data);
});

export const activateLevel = asyncHandler(async (req, res) => {
  const data = await svc.updateAcademicLevelV2(ctx(req), String(req.params.id), {
    status: AcademicEntityStatus.ACTIVE,
  });
  return sendSuccess(res, 200, 'Academic level activated', data);
});

// ─── Academic Sessions ──────────────────────────────────────────────────────

export const listSessions = asyncHandler(async (req, res) => {
  const data = await svc.listAcademicSessions(req.query as never);
  return sendSuccess(res, 200, 'Academic sessions retrieved', data);
});

export const getSession = asyncHandler(async (req, res) => {
  const data = await svc.getAcademicSession(String(req.params.id));
  return sendSuccess(res, 200, 'Academic session retrieved', data);
});

export const createSession = asyncHandler(async (req, res) => {
  const data = await svc.createAcademicSession(ctx(req), req.body);
  return sendSuccess(res, 201, 'Academic session created', data);
});

export const updateSession = asyncHandler(async (req, res) => {
  const data = await svc.updateAcademicSession(ctx(req), String(req.params.id), req.body);
  return sendSuccess(res, 200, 'Academic session updated', data);
});

export const archiveSession = asyncHandler(async (req, res) => {
  const data = await svc.updateAcademicSession(ctx(req), String(req.params.id), {
    status: AcademicEntityStatus.INACTIVE,
  });
  return sendSuccess(res, 200, 'Academic session archived', data);
});

export const activateSession = asyncHandler(async (req, res) => {
  const data = await svc.updateAcademicSession(ctx(req), String(req.params.id), {
    status: AcademicEntityStatus.ACTIVE,
  });
  return sendSuccess(res, 200, 'Academic session activated', data);
});

// ─── Subjects ───────────────────────────────────────────────────────────────

export const listSubjects = asyncHandler(async (req, res) => {
  const data = await svc.listSubjectsV2(req.query as never);
  return sendSuccess(res, 200, 'Subjects retrieved', data);
});

export const createSubject = asyncHandler(async (req, res) => {
  const data = await svc.createSubjectV2(ctx(req), req.body);
  return sendSuccess(res, 201, 'Subject created', data);
});

export const updateSubject = asyncHandler(async (req, res) => {
  const data = await svc.updateSubjectV2(ctx(req), String(req.params.id), req.body);
  return sendSuccess(res, 200, 'Subject updated', data);
});

export const archiveSubject = asyncHandler(async (req, res) => {
  const data = await svc.updateSubjectV2(ctx(req), String(req.params.id), {
    status: AcademicEntityStatus.INACTIVE,
  });
  return sendSuccess(res, 200, 'Subject archived', data);
});

export const activateSubject = asyncHandler(async (req, res) => {
  const data = await svc.updateSubjectV2(ctx(req), String(req.params.id), {
    status: AcademicEntityStatus.ACTIVE,
  });
  return sendSuccess(res, 200, 'Subject activated', data);
});
