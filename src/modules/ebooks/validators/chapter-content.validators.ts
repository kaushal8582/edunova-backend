import { z } from 'zod';
import { CHAPTER_SOURCE_FILE_TYPES } from '../../../constants/ebook.constants';

const objectId = z.string().trim().min(1);

export const chapterContentParamsSchema = z.object({
  bookId: objectId,
  chapterId: objectId,
});

export const sourceFileParamsSchema = chapterContentParamsSchema.extend({
  sourceFileId: z.string().trim().min(1).max(64),
});

export const pageNumberParamsSchema = chapterContentParamsSchema.extend({
  pageNumber: z.coerce.number().int().min(1),
});

export const chapterUploadUrlsSchema = z
  .object({
    files: z
      .array(
        z.object({
          type: z.enum(CHAPTER_SOURCE_FILE_TYPES as [string, ...string[]]),
          originalFileName: z.string().trim().min(1).max(512),
          mimeType: z.string().trim().min(3).max(128),
          sizeBytes: z.number().int().positive(),
        })
      )
      .min(1)
      .max(50),
  })
  .strict();

export const chapterCompleteUploadSchema = z
  .object({
    files: z
      .array(
        z.object({
          sourceFileId: z.string().trim().min(1).max(64),
          storageKey: z
            .string()
            .trim()
            .min(1)
            .max(512)
            .regex(/^[a-zA-Z0-9/_.:-]+$/),
          checksum: z.string().trim().max(128).optional(),
        })
      )
      .min(1)
      .max(50),
  })
  .strict();

export const reorderSourcesSchema = z
  .object({
    orderedSourceFileIds: z.array(z.string().trim().min(1).max(64)).min(1).max(500),
  })
  .strict();

export const reorderPagesSchema = z
  .object({
    orderedPageIds: z.array(objectId).min(1).max(2000),
  })
  .strict();

export type ChapterUploadUrlsInput = z.infer<typeof chapterUploadUrlsSchema>;
export type ChapterCompleteUploadInput = z.infer<typeof chapterCompleteUploadSchema>;
export type ReorderSourcesInput = z.infer<typeof reorderSourcesSchema>;
export type ReorderPagesInput = z.infer<typeof reorderPagesSchema>;
