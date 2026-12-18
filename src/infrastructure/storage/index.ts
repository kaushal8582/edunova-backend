import { getEnv, isTest } from '../../config/env';
import { LocalObjectStorage } from './local.storage';
import { S3CompatibleStorage } from './s3.storage';
import type { ObjectStorage } from './storage.interface';

export type { ObjectStorage, SignedUrlResult, StorageObjectMeta } from './storage.interface';
export { LocalObjectStorage } from './local.storage';
export { S3CompatibleStorage } from './s3.storage';

let storageSingleton: ObjectStorage | null = null;

export function getObjectStorage(): ObjectStorage {
  if (storageSingleton) return storageSingleton;

  const env = getEnv();
  if (env.STORAGE_PROVIDER === 'local' || isTest() || !env.STORAGE_BUCKET) {
    storageSingleton = new LocalObjectStorage(env.LOCAL_STORAGE_DIR);
    return storageSingleton;
  }

  storageSingleton = new S3CompatibleStorage({
    providerName: env.STORAGE_PROVIDER,
  });
  return storageSingleton;
}

/** Human-readable storage mode for startup logs. */
export function describeObjectStorage(): string {
  const env = getEnv();
  if (env.STORAGE_PROVIDER === 'local' || isTest() || !env.STORAGE_BUCKET) {
    return `local (${env.LOCAL_STORAGE_DIR || '.storage'})`;
  }
  return `${env.STORAGE_PROVIDER} bucket=${env.STORAGE_BUCKET} endpoint=${env.STORAGE_ENDPOINT || 'default'}`;
}

/** Test helper */
export function setObjectStorage(storage: ObjectStorage | null): void {
  storageSingleton = storage;
}

export function buildStorageKey(parts: {
  bookId: string;
  versionId: string;
  format: string;
  filename: string;
}): string {
  const safeName = parts.filename
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/^\.+/, '')
    .slice(0, 180);
  return `books/${parts.bookId}/versions/${parts.versionId}/${parts.format.toLowerCase()}/${Date.now()}-${safeName}`;
}

export function buildCoverStorageKey(bookId: string, filename: string): string {
  const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 180);
  return `books/${bookId}/covers/${Date.now()}-${safeName}`;
}

export function buildChapterContentKey(params: {
  bookId: string;
  versionId: string;
  chapterId: string;
  format: string;
}): string {
  return `books/${params.bookId}/versions/${params.versionId}/chapters/${params.chapterId}/${params.format.toLowerCase()}.txt`;
}

export function buildChapterSourceKey(params: {
  bookId: string;
  versionId: string;
  chapterId: string;
  sourceFileId: string;
  filename: string;
}): string {
  const safeName = params.filename
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/^\.+/, '')
    .slice(0, 180);
  return `books/${params.bookId}/versions/${params.versionId}/chapters/${params.chapterId}/sources/${params.sourceFileId}-${safeName}`;
}

export function buildChapterPageImageKey(params: {
  bookId: string;
  versionId: string;
  chapterId: string;
  sourceFileId: string;
  sourcePageNumber: number;
}): string {
  return `books/${params.bookId}/versions/${params.versionId}/chapters/${params.chapterId}/pages/${params.sourceFileId}-p${params.sourcePageNumber}.png`;
}

export function buildChapterOcrJsonKey(params: {
  bookId: string;
  versionId: string;
  chapterId: string;
  sourceFileId: string;
  sourcePageNumber: number;
}): string {
  return `books/${params.bookId}/versions/${params.versionId}/chapters/${params.chapterId}/ocr/${params.sourceFileId}-p${params.sourcePageNumber}.json`;
}

export function buildChapterFinalPdfKey(params: {
  bookId: string;
  versionId: string;
  chapterId: string;
}): string {
  return `books/${params.bookId}/versions/${params.versionId}/chapters/${params.chapterId}/final/chapter-${params.chapterId}.pdf`;
}

export function buildPyqImportFileKey(params: {
  paperId: string;
  importJobId: string;
  fileId: string;
  filename: string;
}): string {
  const safeName = params.filename
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/^\.+/, '')
    .slice(0, 180);
  return `pyq/papers/${params.paperId}/imports/${params.importJobId}/${params.fileId}-${safeName}`;
}

export function buildPyqPaperPdfKey(params: {
  paperYear?: number | null;
  uniqueId: string;
  filename: string;
}): string {
  const safeName = params.filename
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/^\.+/, '')
    .slice(0, 140);
  const yearSeg = params.paperYear ? String(params.paperYear) : 'general';
  return `pyq/papers/${yearSeg}/${params.uniqueId}-${safeName || 'paper.pdf'}`;
}

export function buildQuizImageKey(params: {
  quizSetId: string;
  scope: 'questions' | 'options' | 'explanations';
  uniqueId: string;
  extension: string;
}): string {
  const safeExt = params.extension.replace(/[^a-z0-9]/gi, '').toLowerCase() || 'png';
  return `quiz/${params.quizSetId}/${params.scope}/${params.uniqueId}.${safeExt}`;
}
