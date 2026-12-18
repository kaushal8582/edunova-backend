import { Router, type Request, type Response, type NextFunction } from 'express';
import { getObjectStorage, LocalObjectStorage } from '../infrastructure/storage';
import { ApiError } from '../utils/ApiError';
import { asyncHandler } from '../utils/asyncHandler';

const router = Router();

function getLocalStorage(): LocalObjectStorage {
  const storage = getObjectStorage();
  if (!(storage instanceof LocalObjectStorage)) {
    throw ApiError.badRequest('Local storage endpoints are only available when STORAGE_PROVIDER=local');
  }
  return storage;
}

router.put(
  '/upload/:token',
  asyncHandler(async (req: Request, res: Response) => {
    const storage = getLocalStorage();
    const token = String(req.params.token ?? '');
    const resolved = storage.consumeToken(token);
    if (!resolved || resolved.mode !== 'upload') {
      throw ApiError.badRequest('Upload URL expired or invalid');
    }

    const chunks: Buffer[] = [];
    await new Promise<void>((resolve, reject) => {
      req.on('data', (chunk: Buffer) => chunks.push(chunk));
      req.on('end', () => resolve());
      req.on('error', reject);
    });

    const body = Buffer.concat(chunks);
    const contentType = req.get('content-type') ?? 'application/octet-stream';
    await storage.putObject({
      key: resolved.key,
      body,
      contentType,
    });

    res.status(200).json({ success: true, key: resolved.key, sizeBytes: body.length });
  })
);

router.options(
  '/download/:token',
  (_req: Request, res: Response) => {
    // PDF.js in the mobile WebView fetches signed URLs cross-origin.
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Range');
    res.setHeader('Access-Control-Expose-Headers', 'Content-Length, Content-Range, Accept-Ranges');
    res.status(204).end();
  }
);

router.get(
  '/download/:token',
  asyncHandler(async (req: Request, res: Response) => {
    const storage = getLocalStorage();
    const token = String(req.params.token ?? '');
    const resolved = storage.resolveToken(token);
    if (!resolved || resolved.mode !== 'download') {
      throw ApiError.badRequest('Download URL expired or invalid');
    }

    const buffer = await storage.getObjectBuffer(resolved.key);
    const filename =
      typeof req.query.filename === 'string' ? req.query.filename : 'download';
    const inline = String(req.query.disposition || '').toLowerCase() === 'inline';
    const safeName = filename.replace(/"/g, '');
    const lower = safeName.toLowerCase();
    const contentType = lower.endsWith('.pdf')
      ? 'application/pdf'
      : lower.endsWith('.png')
        ? 'image/png'
        : lower.endsWith('.jpg') || lower.endsWith('.jpeg')
          ? 'image/jpeg'
          : lower.endsWith('.webp')
            ? 'image/webp'
            : 'application/octet-stream';
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Expose-Headers', 'Content-Length, Content-Range, Accept-Ranges');
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Content-Type', contentType);
    res.setHeader(
      'Content-Disposition',
      `${inline ? 'inline' : 'attachment'}; filename="${safeName}"`
    );
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.status(200).send(buffer);
  })
);

router.use((err: unknown, _req: Request, _res: Response, next: NextFunction) => next(err));

export default router;
