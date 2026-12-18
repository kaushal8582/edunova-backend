import type { Request } from 'express';
import { Permission, roleHasPermission } from '../../../constants/permissions';
import { asyncHandler } from '../../../utils/asyncHandler';
import { sendSuccess } from '../../../utils/ApiResponse';
import { getClientIp, getUserAgent } from '../../../utils/client';
import * as svc from '../services/pyq-paper-v2.service';

function adminCtx(req: Request) {
  return {
    adminId: req.user!.id,
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  };
}

function extractUploadedFile(req: Request) {
  const file = req.file;
  if (!file) return undefined;
  return {
    buffer: file.buffer,
    originalName: file.originalname,
    mimeType: file.mimetype,
    sizeBytes: file.size,
  };
}

// ─── Admin Handlers ─────────────────────────────────────────────────────────

export const uploadPyq = asyncHandler(async (req, res) => {
  const canPublish = roleHasPermission(req.user!.role, Permission.PYQ_QUESTION_PUBLISH);
  const data = await svc.uploadPyqPaper({
    ctx: adminCtx(req),
    canPublish,
    file: extractUploadedFile(req),
    body: req.body as Record<string, unknown>,
  });
  return sendSuccess(res, 201, 'PYQ paper uploaded', data);
});

export const adminListPyqs = asyncHandler(async (req, res) => {
  const data = await svc.adminListPyqs(req.query as never);
  return sendSuccess(res, 200, 'PYQ papers retrieved', data);
});

export const adminGetPyq = asyncHandler(async (req, res) => {
  const data = await svc.adminGetPyq(String(req.params.id));
  return sendSuccess(res, 200, 'PYQ paper retrieved', data);
});

export const adminUpdatePyq = asyncHandler(async (req, res) => {
  const data = await svc.adminUpdatePyq({
    ctx: adminCtx(req),
    id: String(req.params.id),
    body: req.body as Record<string, unknown>,
    file: extractUploadedFile(req),
  });
  return sendSuccess(res, 200, 'PYQ paper updated', data);
});

export const adminPublishPyq = asyncHandler(async (req, res) => {
  const publish =
    typeof req.body?.publish === 'boolean' ? Boolean(req.body.publish) : true;
  const data = await svc.adminPublishPyq({
    ctx: adminCtx(req),
    id: String(req.params.id),
    publish,
  });
  return sendSuccess(
    res,
    200,
    publish ? 'PYQ paper published' : 'PYQ paper unpublished',
    data
  );
});

export const adminArchivePyq = asyncHandler(async (req, res) => {
  const data = await svc.adminArchivePyq({
    ctx: adminCtx(req),
    id: String(req.params.id),
  });
  return sendSuccess(res, 200, 'PYQ paper archived', data);
});

export const adminViewPyq = asyncHandler(async (req, res) => {
  const data = await svc.adminGetPyqViewUrl(String(req.params.id));
  return sendSuccess(res, 200, 'PYQ preview URL generated', data);
});

// ─── Student Handlers ───────────────────────────────────────────────────────

export const studentGetFilters = asyncHandler(async (req, res) => {
  const data = await svc.studentGetPyqFilters(req.user!.id, req.query as never);
  return sendSuccess(res, 200, 'PYQ filters retrieved', data);
});

export const studentListPyqs = asyncHandler(async (req, res) => {
  const data = await svc.studentListPyqs(req.user!.id, req.query as never);
  return sendSuccess(res, 200, 'PYQ papers retrieved', data);
});

export const studentGetPyq = asyncHandler(async (req, res) => {
  const data = await svc.studentGetPyq(req.user!.id, String(req.params.id));
  return sendSuccess(res, 200, 'PYQ paper retrieved', data);
});

export const studentViewPyq = asyncHandler(async (req, res) => {
  const data = await svc.studentGetPyqFileUrl({
    userId: req.user!.id,
    id: String(req.params.id),
    disposition: 'inline',
  });
  return sendSuccess(res, 200, 'PYQ view URL generated', data);
});

export const studentDownloadPyq = asyncHandler(async (req, res) => {
  const data = await svc.studentGetPyqFileUrl({
    userId: req.user!.id,
    id: String(req.params.id),
    disposition: 'attachment',
  });
  return sendSuccess(res, 200, 'PYQ download URL generated', data);
});
