import { randomUUID } from 'node:crypto';
import { getEnv } from '../../../config/env';
import { QUIZ_ALLOWED_IMAGE_MIMES } from '../../../constants/quiz.constants';
import { buildQuizImageKey, getObjectStorage } from '../../../infrastructure/storage';
import { ApiError } from '../../../utils/ApiError';
import { QuizQuestion, type IQuizImageAsset } from '../models/quiz-question.model';

const MAGIC_SIGNATURES: Array<{
  mime: (typeof QUIZ_ALLOWED_IMAGE_MIMES)[number];
  ext: string;
  match: (buf: Buffer) => boolean;
}> = [
  {
    mime: 'image/jpeg',
    ext: 'jpg',
    match: (b) => b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  },
  {
    mime: 'image/png',
    ext: 'png',
    match: (b) =>
      b.length >= 8 &&
      b[0] === 0x89 &&
      b[1] === 0x50 &&
      b[2] === 0x4e &&
      b[3] === 0x47 &&
      b[4] === 0x0d &&
      b[5] === 0x0a &&
      b[6] === 0x1a &&
      b[7] === 0x0a,
  },
  {
    mime: 'image/webp',
    ext: 'webp',
    match: (b) =>
      b.length >= 12 &&
      b.subarray(0, 4).toString('ascii') === 'RIFF' &&
      b.subarray(8, 12).toString('ascii') === 'WEBP',
  },
  {
    mime: 'image/gif',
    ext: 'gif',
    match: (b) =>
      b.length >= 6 &&
      (b.subarray(0, 6).toString('ascii') === 'GIF87a' ||
        b.subarray(0, 6).toString('ascii') === 'GIF89a'),
  },
];

export interface UploadedImageFile {
  buffer: Buffer;
  mimetype: string;
  size: number;
  originalname: string;
}

export function validateImageBuffer(file: UploadedImageFile): {
  mimeType: string;
  extension: string;
} {
  if (!file || !file.buffer || file.buffer.length === 0) {
    throw ApiError.badRequest('Image file is required');
  }
  const maxBytes = getEnv().MAX_QUIZ_IMAGE_BYTES;
  if (file.size > maxBytes || file.buffer.length > maxBytes) {
    throw ApiError.badRequest(
      `Image exceeds maximum allowed size of ${Math.round(maxBytes / (1024 * 1024))}MB`
    );
  }

  const declaredMime = (file.mimetype || '').toLowerCase();
  if (!(QUIZ_ALLOWED_IMAGE_MIMES as readonly string[]).includes(declaredMime)) {
    throw ApiError.badRequest('Unsupported image format. Allowed: JPEG, PNG, WebP, GIF');
  }

  const detected = MAGIC_SIGNATURES.find((sig) => sig.match(file.buffer));
  if (!detected) {
    throw ApiError.badRequest('Invalid image file signature');
  }
  if (detected.mime !== declaredMime) {
    throw ApiError.badRequest(
      `Image content (${detected.mime}) does not match declared MIME type (${declaredMime})`
    );
  }

  return { mimeType: detected.mime, extension: detected.ext };
}

export async function uploadQuizImage(params: {
  quizSetId: string;
  scope: 'questions' | 'options' | 'explanations';
  file: UploadedImageFile;
}): Promise<IQuizImageAsset> {
  const { mimeType, extension } = validateImageBuffer(params.file);
  const storage = getObjectStorage();
  const storageKey = buildQuizImageKey({
    quizSetId: params.quizSetId,
    scope: params.scope,
    uniqueId: randomUUID(),
    extension,
  });

  await storage.putObject({
    key: storageKey,
    body: params.file.buffer,
    contentType: mimeType,
  });

  return {
    storageKey,
    storageProvider: storage.providerName,
    mimeType,
    sizeBytes: params.file.buffer.length,
    originalFileName: (params.file.originalname || `image.${extension}`).slice(0, 200),
    uploadedAt: new Date(),
  };
}

/**
 * Deletes an image from object storage ONLY if no other QuizQuestion references the same key.
 */
export async function safeDeleteQuizImageIfUnreferenced(
  storageKey?: string | null,
  excludeQuestionId?: string
): Promise<void> {
  if (!storageKey) return;
  try {
    const query: Record<string, unknown> = {
      $or: [
        { 'questionImage.storageKey': storageKey },
        { 'options.image.storageKey': storageKey },
        { 'explanationImage.storageKey': storageKey },
      ],
    };
    if (excludeQuestionId) {
      query._id = { $ne: excludeQuestionId };
    }
    const refCount = await QuizQuestion.countDocuments(query);
    if (refCount > 0) return;

    await getObjectStorage().deleteObject(storageKey);
  } catch (err) {
    console.warn(
      '[quiz:image-cleanup] failed to delete image:',
      err instanceof Error ? err.message : err
    );
  }
}
