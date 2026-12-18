import { randomUUID } from 'node:crypto';
import path from 'node:path';
import {
  QuestionImportFileStatus,
  QuestionImportFileType,
  QuestionImportJobStatus,
  QuestionImportJobType,
  QuestionPaperStatus,
  QuestionSourceType,
  QuestionStatus,
} from '../../../constants/pyq.constants';
import { getEnv } from '../../../config/env';
import { enqueueQuestionImportJob } from '../../../infrastructure/queues/bullmq';
import {
  buildPyqImportFileKey,
  getObjectStorage,
} from '../../../infrastructure/storage';
import { AdminAuditAction } from '../../shared/constants';
import { writeAdminAuditLog } from '../../admin/services/audit.service';
import { ApiError } from '../../../utils/ApiError';
import { isValidObjectId } from '../../../utils/mongo';
import { Question } from '../models/question.model';
import { QuestionImportJob } from '../models/question-import-job.model';
import { QuestionPaper } from '../models/question-paper.model';
import { serializeQuestionAdmin } from '../utils/serializers';
import { processQuestionImportJob } from '../workers/question-import-processor';
import type {
  CompleteImportInput,
  ImportUploadUrlsInput,
  PatchImportQuestionInput,
  StartImportInput,
} from '../validators/admin-import.validators';
import * as questionService from './admin-question.service';

type AuditCtx = { adminId: string; ipAddress?: string; userAgent?: string };

function serializeImportJob(job: {
  _id: { toString(): string };
  examId: { toString(): string };
  subjectId: { toString(): string };
  paperId: { toString(): string };
  academicLevelId?: { toString(): string };
  syllabusId?: { toString(): string };
  jobType: string;
  status: string;
  progress: number;
  totalPages: number;
  processedPages: number;
  failedPages: number;
  uploadedFiles: unknown[];
  pageResults: unknown[];
  extractedQuestionIds: Array<{ toString(): string }>;
  errorLog: unknown[];
  workerJobId?: string;
  createdBy: { toString(): string };
  completedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: job._id.toString(),
    examId: job.examId.toString(),
    subjectId: job.subjectId.toString(),
    paperId: job.paperId.toString(),
    academicLevelId: job.academicLevelId?.toString() ?? null,
    syllabusId: job.syllabusId?.toString() ?? null,
    jobType: job.jobType,
    status: job.status,
    progress: job.progress,
    totalPages: job.totalPages,
    processedPages: job.processedPages,
    failedPages: job.failedPages,
    uploadedFiles: job.uploadedFiles,
    pageResults: job.pageResults,
    extractedQuestionIds: job.extractedQuestionIds.map((id) => id.toString()),
    errorLog: job.errorLog,
    workerJobId: job.workerJobId ?? null,
    createdBy: job.createdBy.toString(),
    completedAt: job.completedAt ?? null,
    createdAt: job.createdAt,
    updatedAt: job.updatedAt,
  };
}

async function loadPaperForImport(paperId: string) {
  if (!isValidObjectId(paperId)) throw ApiError.badRequest('Invalid paper id');
  const paper = await QuestionPaper.findById(paperId);
  if (!paper) throw ApiError.notFound('Question paper not found');
  if (
    paper.status === QuestionPaperStatus.PUBLISHED ||
    paper.status === QuestionPaperStatus.ARCHIVED
  ) {
    throw ApiError.badRequest('Cannot import into a published or archived paper');
  }
  return paper;
}

function validateFileSize(type: string, sizeBytes: number, fileName: string) {
  const env = getEnv();
  if (type === QuestionImportFileType.PDF && sizeBytes > env.MAX_PDF_BYTES) {
    throw ApiError.badRequest(`PDF exceeds max size: ${fileName}`);
  }
  if (type === QuestionImportFileType.IMAGE && sizeBytes > env.MAX_CHAPTER_IMAGE_BYTES) {
    throw ApiError.badRequest(`Image exceeds max size: ${fileName}`);
  }
}

export async function createImportUploadUrls(
  params: AuditCtx & { paperId: string; input: ImportUploadUrlsInput }
) {
  const paper = await loadPaperForImport(params.paperId);
  const env = getEnv();
  const storage = getObjectStorage();

  for (const f of params.input.files) {
    validateFileSize(f.type, f.sizeBytes, f.originalFileName);
  }

  const hasPdf = params.input.files.some((f) => f.type === 'PDF');
  const hasImage = params.input.files.some((f) => f.type === 'IMAGE');
  const jobType =
    hasPdf && hasImage
      ? QuestionImportJobType.MIXED
      : hasPdf
        ? QuestionImportJobType.PDF
        : QuestionImportJobType.IMAGES;

  const job = await QuestionImportJob.create({
    examId: paper.examId,
    subjectId: paper.subjectId,
    paperId: paper._id,
    academicLevelId: paper.academicLevelId,
    syllabusId: paper.syllabusId,
    jobType,
    status: QuestionImportJobStatus.PENDING_UPLOAD,
    progress: 0,
    uploadedFiles: [],
    createdBy: params.adminId,
  });

  const uploads = [];
  let order = 0;
  for (const item of params.input.files) {
    const fileId = randomUUID().replace(/-/g, '').slice(0, 24);
    const storageKey = buildPyqImportFileKey({
      paperId: paper._id.toString(),
      importJobId: job._id.toString(),
      fileId,
      filename: item.originalFileName,
    });
    const signed = await storage.createUploadUrl({
      key: storageKey,
      contentType: item.mimeType,
      expiresInSeconds: env.STORAGE_UPLOAD_URL_EXPIRES_SECONDS,
    });

    job.uploadedFiles.push({
      fileId,
      type: item.type as QuestionImportFileType,
      originalFileName: item.originalFileName,
      storageKey,
      mimeType: item.mimeType,
      sizeBytes: item.sizeBytes,
      uploadOrder: order,
      status: QuestionImportFileStatus.PENDING,
    });
    order += 1;

    uploads.push({
      fileId,
      type: item.type,
      storageKey,
      uploadUrl: signed.url,
      headers: signed.headers ?? {},
      expiresInSeconds: signed.expiresInSeconds,
      uploadOrder: order - 1,
    });
  }

  job.markModified('uploadedFiles');
  await job.save();

  paper.status = QuestionPaperStatus.IMPORTING;
  await paper.save();

  await writeAdminAuditLog({
    adminId: params.adminId,
    action: AdminAuditAction.QUESTION_IMPORT,
    resourceType: 'QuestionImportJob',
    resourceId: job._id,
    changes: { after: { paperId: params.paperId, fileCount: uploads.length } },
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
  });

  return {
    job: serializeImportJob(job.toObject()),
    uploads,
  };
}

export async function completeImportUpload(
  params: AuditCtx & { paperId: string; input: CompleteImportInput }
) {
  await loadPaperForImport(params.paperId);
  if (!isValidObjectId(params.input.jobId)) throw ApiError.badRequest('Invalid job id');

  const job = await QuestionImportJob.findOne({
    _id: params.input.jobId,
    paperId: params.paperId,
  });
  if (!job) throw ApiError.notFound('Import job not found');
  if (
    job.status !== QuestionImportJobStatus.PENDING_UPLOAD &&
    job.status !== QuestionImportJobStatus.FAILED
  ) {
    throw ApiError.badRequest(`Cannot complete upload in status ${job.status}`);
  }

  const storage = getObjectStorage();
  for (const item of params.input.files) {
    const file = job.uploadedFiles.find((f) => f.fileId === item.fileId);
    if (!file) throw ApiError.badRequest(`Unknown fileId: ${item.fileId}`);
    if (file.storageKey !== item.storageKey) {
      throw ApiError.badRequest(`storageKey mismatch for file ${item.fileId}`);
    }
    const meta = await storage.headObject(item.storageKey);
    if (!meta) throw ApiError.badRequest(`Uploaded object not found: ${item.fileId}`);
    file.sizeBytes = meta.sizeBytes ?? file.sizeBytes;
    file.status = QuestionImportFileStatus.UPLOADED;
    file.uploadedAt = new Date();
  }

  job.markModified('uploadedFiles');
  await job.save();
  return startProcessing({ ...params, job });
}

/** One-shot import when files are already in storage. */
export async function startImport(
  params: AuditCtx & { paperId: string; input: StartImportInput }
) {
  const paper = await loadPaperForImport(params.paperId);

  for (const f of params.input.files) {
    validateFileSize(f.type, f.sizeBytes, f.originalFileName);
    const ext = path.extname(f.originalFileName).toLowerCase();
    if (f.type === 'PDF' && f.mimeType !== 'application/pdf' && ext !== '.pdf') {
      throw ApiError.badRequest(`Invalid PDF: ${f.originalFileName}`);
    }
  }

  const hasPdf = params.input.files.some((f) => f.type === 'PDF');
  const hasImage = params.input.files.some((f) => f.type === 'IMAGE');
  const jobType =
    hasPdf && hasImage
      ? QuestionImportJobType.MIXED
      : hasPdf
        ? QuestionImportJobType.PDF
        : QuestionImportJobType.IMAGES;

  const storage = getObjectStorage();
  const uploadedFiles = [];
  let order = 0;
  for (const item of params.input.files) {
    const meta = await storage.headObject(item.storageKey);
    if (!meta) throw ApiError.badRequest(`Object not found: ${item.storageKey}`);
    uploadedFiles.push({
      fileId: randomUUID().replace(/-/g, '').slice(0, 24),
      type: item.type as QuestionImportFileType,
      originalFileName: item.originalFileName,
      storageKey: item.storageKey,
      mimeType: item.mimeType,
      sizeBytes: item.sizeBytes,
      uploadOrder: order,
      status: QuestionImportFileStatus.UPLOADED,
      uploadedAt: new Date(),
    });
    order += 1;
  }

  const job = await QuestionImportJob.create({
    examId: paper.examId,
    subjectId: paper.subjectId,
    paperId: paper._id,
    academicLevelId: paper.academicLevelId,
    syllabusId: paper.syllabusId,
    jobType,
    status: QuestionImportJobStatus.QUEUED,
    progress: 0,
    uploadedFiles,
    createdBy: params.adminId,
  });

  paper.status = QuestionPaperStatus.IMPORTING;
  await paper.save();

  await writeAdminAuditLog({
    adminId: params.adminId,
    action: AdminAuditAction.QUESTION_IMPORT,
    resourceType: 'QuestionImportJob',
    resourceId: job._id,
    changes: { after: { paperId: params.paperId, mode: 'start' } },
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
  });

  return startProcessing({ ...params, job });
}

async function startProcessing(
  params: AuditCtx & { job: InstanceType<typeof QuestionImportJob> }
) {
  const job = params.job;
  job.status = QuestionImportJobStatus.QUEUED;
  await job.save();

  const workerJobId = await enqueueQuestionImportJob({
    importJobId: job._id.toString(),
    paperId: job.paperId.toString(),
    requestedBy: params.adminId,
  });

  if (workerJobId) {
    job.workerJobId = workerJobId;
    await job.save();
  } else {
    // Inline processing (tests / DISABLE_BOOK_QUEUE)
    await processQuestionImportJob({
      importJobId: job._id.toString(),
      paperId: job.paperId.toString(),
      requestedBy: params.adminId,
    });
  }

  const fresh = await QuestionImportJob.findById(job._id).lean();
  return serializeImportJob(fresh!);
}

export async function getImportJob(jobId: string) {
  if (!isValidObjectId(jobId)) throw ApiError.badRequest('Invalid job id');
  const job = await QuestionImportJob.findById(jobId).lean();
  if (!job) throw ApiError.notFound('Import job not found');
  return serializeImportJob(job);
}

export async function listImportJobQuestions(jobId: string) {
  if (!isValidObjectId(jobId)) throw ApiError.badRequest('Invalid job id');
  const job = await QuestionImportJob.findById(jobId).lean();
  if (!job) throw ApiError.notFound('Import job not found');

  const questions = await Question.find({
    _id: { $in: job.extractedQuestionIds },
  })
    .select('+answerConfiguration')
    .lean();

  return {
    jobId,
    items: questions.map((q) => serializeQuestionAdmin(q, { includeAnswerKey: true })),
  };
}

export async function patchImportJobQuestion(
  params: AuditCtx & {
    jobId: string;
    questionId: string;
    input: PatchImportQuestionInput;
  }
) {
  if (!isValidObjectId(params.jobId) || !isValidObjectId(params.questionId)) {
    throw ApiError.badRequest('Invalid id');
  }
  const job = await QuestionImportJob.findById(params.jobId).lean();
  if (!job) throw ApiError.notFound('Import job not found');
  if (!job.extractedQuestionIds.some((id) => id.toString() === params.questionId)) {
    throw ApiError.badRequest('Question does not belong to this import job');
  }

  return questionService.updateQuestion({
    adminId: params.adminId,
    questionId: params.questionId,
    input: params.input,
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
  });
}

export async function completeImportReview(params: AuditCtx & { jobId: string }) {
  if (!isValidObjectId(params.jobId)) throw ApiError.badRequest('Invalid job id');
  const job = await QuestionImportJob.findById(params.jobId);
  if (!job) throw ApiError.notFound('Import job not found');
  if (job.status !== QuestionImportJobStatus.AWAITING_REVIEW) {
    throw ApiError.badRequest('Import job is not awaiting review');
  }

  // Ensure extracted questions remain drafts (never auto-publish)
  await Question.updateMany(
    {
      _id: { $in: job.extractedQuestionIds },
      'source.type': QuestionSourceType.IMPORTED,
      status: { $nin: [QuestionStatus.PUBLISHED, QuestionStatus.ARCHIVED] },
    },
    { $set: { status: QuestionStatus.DRAFT } }
  );

  job.status = QuestionImportJobStatus.COMPLETED;
  job.completedAt = new Date();
  await job.save();

  const paper = await QuestionPaper.findById(job.paperId);
  if (paper && paper.status === QuestionPaperStatus.IMPORTING) {
    paper.status = QuestionPaperStatus.UNDER_REVIEW;
    await paper.save();
  }

  await writeAdminAuditLog({
    adminId: params.adminId,
    action: AdminAuditAction.QUESTION_IMPORT,
    resourceType: 'QuestionImportJob',
    resourceId: job._id,
    changes: {
      after: {
        status: job.status,
        extractedCount: job.extractedQuestionIds.length,
      },
      meta: { phase: 'complete-review' },
    },
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
  });

  return serializeImportJob(job.toObject());
}

export async function retryImportJob(params: AuditCtx & { jobId: string }) {
  if (!isValidObjectId(params.jobId)) throw ApiError.badRequest('Invalid job id');
  const job = await QuestionImportJob.findById(params.jobId);
  if (!job) throw ApiError.notFound('Import job not found');
  if (
    job.status !== QuestionImportJobStatus.FAILED &&
    job.status !== QuestionImportJobStatus.AWAITING_REVIEW
  ) {
    throw ApiError.badRequest('Only failed or reviewable jobs can be retried');
  }

  // Soft-delete prior extracted drafts from this job before re-run
  if (job.extractedQuestionIds.length) {
    await Question.updateMany(
      { _id: { $in: job.extractedQuestionIds }, status: QuestionStatus.DRAFT },
      { $set: { status: QuestionStatus.ARCHIVED, tags: ['import-retry-archived'] } }
    );
  }

  job.extractedQuestionIds = [];
  job.pageResults = [];
  job.errorLog = [];
  job.processedPages = 0;
  job.failedPages = 0;
  job.progress = 0;
  job.completedAt = undefined;
  for (const f of job.uploadedFiles) {
    if (f.status === QuestionImportFileStatus.FAILED || f.status === QuestionImportFileStatus.COMPLETED) {
      f.status = QuestionImportFileStatus.UPLOADED;
      f.errorMessage = undefined;
    }
  }
  job.markModified('uploadedFiles');
  job.markModified('pageResults');
  job.markModified('errorLog');
  job.markModified('extractedQuestionIds');
  await job.save();

  return startProcessing({ ...params, job });
}
