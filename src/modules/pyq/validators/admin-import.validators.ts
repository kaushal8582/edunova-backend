import { z } from 'zod';
import {
  ALLOWED_PYQ_IMPORT_IMAGE_MIME_TYPES,
  QUESTION_IMPORT_FILE_TYPES,
} from '../../../constants/pyq.constants';
import { updateQuestionSchema } from './admin-question.validators';

const objectId = z.string().trim().min(1);

export const importPaperParamsSchema = z.object({ paperId: objectId });
export const importJobParamsSchema = z.object({ jobId: objectId });
export const importJobQuestionParamsSchema = z.object({
  jobId: objectId,
  questionId: objectId,
});

const fileMetaSchema = z
  .object({
    type: z.enum(QUESTION_IMPORT_FILE_TYPES as [string, ...string[]]),
    originalFileName: z.string().trim().min(1).max(500),
    mimeType: z.string().trim().min(3).max(128),
    sizeBytes: z.number().int().positive(),
  })
  .strict();

export const importUploadUrlsSchema = z
  .object({
    files: z.array(fileMetaSchema).min(1).max(50),
  })
  .strict()
  .superRefine((data, ctx) => {
    for (let i = 0; i < data.files.length; i += 1) {
      const f = data.files[i]!;
      if (f.type === 'PDF') {
        if (f.mimeType !== 'application/pdf' && !f.originalFileName.toLowerCase().endsWith('.pdf')) {
          ctx.addIssue({
            code: 'custom',
            message: 'Invalid PDF mime/extension',
            path: ['files', i],
          });
        }
      } else if (
        !(ALLOWED_PYQ_IMPORT_IMAGE_MIME_TYPES as readonly string[]).includes(f.mimeType)
      ) {
        ctx.addIssue({
          code: 'custom',
          message: 'Unsupported image mime type',
          path: ['files', i],
        });
      }
    }
  });

export const completeImportSchema = z
  .object({
    jobId: objectId,
    files: z
      .array(
        z
          .object({
            fileId: z.string().trim().min(1).max(64),
            storageKey: z
              .string()
              .trim()
              .min(1)
              .max(512)
              .regex(/^[a-zA-Z0-9/_.:-]+$/),
          })
          .strict()
      )
      .min(1)
      .max(50),
  })
  .strict();

/** Convenience: start import in one shot when storage keys already known. */
export const startImportSchema = z
  .object({
    files: z
      .array(
        fileMetaSchema.extend({
          storageKey: z
            .string()
            .trim()
            .min(1)
            .max(512)
            .regex(/^[a-zA-Z0-9/_.:-]+$/),
        })
      )
      .min(1)
      .max(50),
  })
  .strict();

export const patchImportQuestionSchema = updateQuestionSchema;

export type ImportUploadUrlsInput = z.infer<typeof importUploadUrlsSchema>;
export type CompleteImportInput = z.infer<typeof completeImportSchema>;
export type StartImportInput = z.infer<typeof startImportSchema>;
export type PatchImportQuestionInput = z.infer<typeof patchImportQuestionSchema>;
