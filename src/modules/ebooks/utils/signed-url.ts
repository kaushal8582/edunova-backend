import { getEnv } from '../../../config/env';
import { getObjectStorage } from '../../../infrastructure/storage';
import { ApiError } from '../../../utils/ApiError';

/** Make local relative signed URLs absolute for mobile / cross-origin clients. */
export function absolutizeStorageUrl(url: string): string {
  if (/^https?:\/\//i.test(url)) return url;
  const base = getEnv().PUBLIC_API_BASE_URL || `http://127.0.0.1:${getEnv().PORT}`;
  if (url.startsWith('/')) return `${base}${url}`;
  return `${base}/${url}`;
}

/** Public object URL when R2_PUBLIC_URL / STORAGE_PUBLIC_URL is configured. */
export function buildPublicObjectUrl(key: string): string | null {
  const base = getEnv().STORAGE_PUBLIC_URL;
  if (!base) return null;
  const path = key.replace(/^\/+/, '');
  return `${base.replace(/\/$/, '')}/${path}`;
}

export async function createAbsoluteDownloadUrl(params: {
  key: string;
  expiresInSeconds?: number;
  filename?: string;
  disposition?: 'inline' | 'attachment';
  /** When true (default), fail fast if the object is missing from storage. */
  requireExists?: boolean;
}): Promise<{ url: string; expiresInSeconds: number }> {
  const env = getEnv();
  const storage = getObjectStorage();
  if (params.requireExists !== false) {
    const meta = await storage.headObject(params.key);
    if (!meta) {
      throw ApiError.notFound(
        'PDF file is missing from storage. Re-upload the book PDF in Admin (files uploaded before R2 was configured are not in the bucket).'
      );
    }
  }

  // Prefer public r2.dev / custom domain when configured (no signed URL expiry).
  const publicUrl = buildPublicObjectUrl(params.key);
  if (publicUrl) {
    return {
      url: publicUrl,
      expiresInSeconds: params.expiresInSeconds ?? env.STORAGE_READ_URL_EXPIRES_SECONDS,
    };
  }

  const signed = await storage.createDownloadUrl({
    key: params.key,
    expiresInSeconds: params.expiresInSeconds ?? env.STORAGE_READ_URL_EXPIRES_SECONDS,
    filename: params.filename,
    disposition: params.disposition,
  });
  return {
    url: absolutizeStorageUrl(signed.url),
    expiresInSeconds: signed.expiresInSeconds,
  };
}
