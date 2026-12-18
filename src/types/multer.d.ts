declare module 'multer' {
  import type { RequestHandler } from 'express';

  export interface MulterFile {
    fieldname: string;
    originalname: string;
    encoding: string;
    mimetype: string;
    size: number;
    buffer: Buffer;
  }

  export class MulterError extends Error {
    code: string;
    field?: string;
  }

  export interface MulterOptions {
    storage?: unknown;
    limits?: {
      fileSize?: number;
      files?: number;
    };
  }

  export interface MulterInstance {
    single(fieldName: string): RequestHandler;
  }

  interface MulterStatic {
    (options?: MulterOptions): MulterInstance;
    memoryStorage(): unknown;
    MulterError: typeof MulterError;
  }

  const multer: MulterStatic;
  export default multer;
}

declare namespace Express {
  interface Request {
    file?: {
      fieldname: string;
      originalname: string;
      encoding: string;
      mimetype: string;
      size: number;
      buffer: Buffer;
    };
  }
}
