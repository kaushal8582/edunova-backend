import { config as loadDotenv } from 'dotenv';
import { z } from 'zod';

loadDotenv();

/**
 * Accept both STORAGE_* and Cloudflare R2_* aliases.
 * When R2_BUCKET (+ keys/endpoint) are present and STORAGE_PROVIDER is unset,
 * automatically enable `r2` so PDFs/images leave the API server disk.
 * Set STORAGE_PROVIDER=local explicitly to keep using local disk even with R2_* set.
 */
function normalizeStorageEnv(
  source: Record<string, string | undefined>
): Record<string, string | undefined> {
  const next: Record<string, string | undefined> = { ...source };

  next.STORAGE_BUCKET = next.STORAGE_BUCKET?.trim() || next.R2_BUCKET?.trim() || undefined;
  next.STORAGE_ENDPOINT = next.STORAGE_ENDPOINT?.trim() || next.R2_ENDPOINT?.trim() || undefined;
  next.STORAGE_ACCESS_KEY_ID =
    next.STORAGE_ACCESS_KEY_ID?.trim() || next.R2_ACCESS_KEY_ID?.trim() || undefined;
  next.STORAGE_SECRET_ACCESS_KEY =
    next.STORAGE_SECRET_ACCESS_KEY?.trim() || next.R2_SECRET_ACCESS_KEY?.trim() || undefined;
  next.STORAGE_PUBLIC_URL =
    next.STORAGE_PUBLIC_URL?.trim() || next.R2_PUBLIC_URL?.trim() || undefined;

  const provider = next.STORAGE_PROVIDER?.trim();
  const looksLikeR2 =
    Boolean(next.R2_BUCKET?.trim()) ||
    Boolean(next.STORAGE_ENDPOINT?.includes('r2.cloudflarestorage.com'));

  if (!provider && looksLikeR2 && next.STORAGE_BUCKET && next.STORAGE_ACCESS_KEY_ID) {
    next.STORAGE_PROVIDER = 'r2';
  }

  if ((next.STORAGE_PROVIDER === 'r2' || (!provider && looksLikeR2)) && next.STORAGE_BUCKET) {
    next.STORAGE_PROVIDER = next.STORAGE_PROVIDER || 'r2';
    next.STORAGE_REGION = next.STORAGE_REGION?.trim() || 'auto';
    if (next.STORAGE_FORCE_PATH_STYLE == null || next.STORAGE_FORCE_PATH_STYLE === '') {
      next.STORAGE_FORCE_PATH_STYLE = 'true';
    }
  }

  return next;
}

/** Render/dashboard often sets env vars to "" — treat blank as unset so defaults apply. */
const emptyToUndefined = (v: unknown) =>
  v === '' || v === null || v === undefined ? undefined : v;

const optionalUrl = z.preprocess(
  emptyToUndefined,
  z
    .string()
    .url()
    .optional()
    .transform((v) => (v ? v.replace(/\/$/, '') : undefined))
);

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  MONGODB_URI: z.preprocess(
    emptyToUndefined,
    z.string().min(1, 'MONGODB_URI is required')
  ),
  REDIS_URL: z.preprocess(
    emptyToUndefined,
    z
      .string()
      .min(1)
      .refine(
        (v) => {
          try {
            // eslint-disable-next-line no-new
            new URL(v);
            return true;
          } catch {
            return false;
          }
        },
        { message: 'REDIS_URL must be a valid redis:// or rediss:// URL' }
      )
      .default('redis://127.0.0.1:6379')
  ),
  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
  JWT_REFRESH_SECRET: z.string().min(32, 'JWT_REFRESH_SECRET must be at least 32 characters'),
  JWT_ACCESS_EXPIRES_IN: z.string().default('15m'),
  JWT_REFRESH_EXPIRES_IN: z.string().default('30d'),
  FRONTEND_URL: z.preprocess(
    emptyToUndefined,
    z.string().url().default('http://localhost:3000')
  ),
  /** Absolute API origin for signed storage URLs / health self-ping. */
  PUBLIC_API_BASE_URL: optionalUrl,
  COOKIE_DOMAIN: z.preprocess(emptyToUndefined, z.string().optional()),
  COOKIE_SECURE: z
    .string()
    .optional()
    .transform((v) => (v == null || v === '' ? undefined : v === 'true')),
  CORS_ORIGINS: z.preprocess(emptyToUndefined, z.string().optional()),
  SMTP_HOST: z.preprocess(
    emptyToUndefined,
    z.string().optional()
  ),
  SMTP_PORT: z.preprocess(
    (v) => (v === '' || v == null ? undefined : v),
    z.coerce.number().int().positive().optional()
  ),
  SMTP_USER: z.preprocess(emptyToUndefined, z.string().optional()),
  SMTP_PASSWORD: z.preprocess(emptyToUndefined, z.string().optional()),
  SMTP_FROM: z.preprocess(emptyToUndefined, z.string().optional()),
  ARGON2_MEMORY_COST: z.coerce.number().int().positive().default(19456),
  ARGON2_TIME_COST: z.coerce.number().int().positive().default(2),
  ARGON2_PARALLELISM: z.coerce.number().int().positive().default(1),
  EMAIL_VERIFICATION_OTP_TTL_SECONDS: z.coerce.number().int().positive().default(900),
  EMAIL_VERIFICATION_RESEND_COOLDOWN_SECONDS: z.coerce.number().int().positive().default(60),
  PASSWORD_RESET_TTL_SECONDS: z.coerce.number().int().positive().default(3600),
  REFRESH_COOKIE_NAME: z.string().default('refreshToken'),
  CSRF_COOKIE_NAME: z.string().default('csrfToken'),

  // Object storage (S3 / R2 / local). R2_* aliases are normalized in loadEnv().
  STORAGE_PROVIDER: z.enum(['local', 's3', 'r2']).default('local'),
  STORAGE_BUCKET: z.preprocess(emptyToUndefined, z.string().optional()),
  STORAGE_REGION: z.preprocess(emptyToUndefined, z.string().optional()),
  STORAGE_ENDPOINT: optionalUrl,
  STORAGE_ACCESS_KEY_ID: z.preprocess(emptyToUndefined, z.string().optional()),
  STORAGE_SECRET_ACCESS_KEY: z.preprocess(emptyToUndefined, z.string().optional()),
  STORAGE_FORCE_PATH_STYLE: z
    .string()
    .optional()
    .transform((v) => v === 'true'),
  /** Optional public CDN/base URL for objects (R2 custom domain / r2.dev). */
  STORAGE_PUBLIC_URL: optionalUrl,
  LOCAL_STORAGE_DIR: z.preprocess(emptyToUndefined, z.string().optional()),
  STORAGE_UPLOAD_URL_EXPIRES_SECONDS: z.coerce.number().int().positive().default(900),
  STORAGE_READ_URL_EXPIRES_SECONDS: z.coerce.number().int().positive().default(300),
  MAX_PDF_BYTES: z.coerce.number().int().positive().default(104857600),
  MAX_EPUB_BYTES: z.coerce.number().int().positive().default(52428800),
  MAX_COVER_BYTES: z.coerce.number().int().positive().default(5242880),
  MAX_CHAPTER_IMAGE_BYTES: z.coerce.number().int().positive().default(15728640),
  MAX_QUIZ_IMAGE_BYTES: z.coerce.number().int().positive().default(5242880),
  APP_TIMEZONE: z.string().default('Asia/Kolkata'),
  QUIZ_RECONCILE_INTERVAL_MS: z.coerce.number().int().positive().default(60000),
  MAX_CHAPTER_PDF_PAGES: z.coerce.number().int().positive().default(200),
  OCR_DPI: z.coerce.number().int().min(150).max(400).default(250),
  OCR_LOW_CONFIDENCE_THRESHOLD: z.coerce.number().min(0).max(100).default(60),
  REQUIRE_COVER_TO_PUBLISH: z
    .string()
    .optional()
    .transform((v) => v === 'true'),
  REQUIRE_CHAPTER_APPROVAL_TO_PUBLISH: z
    .string()
    .optional()
    .transform((v) => (v == null || v === '' ? true : v === 'true')),
  OCR_PROVIDER: z.enum(['none', 'stub', 'tesseract']).default('none'),
  DISABLE_BOOK_QUEUE: z
    .string()
    .optional()
    .transform((v) => v === 'true'),
  /** Self-ping GET /health (keeps free hosts awake). Default on. */
  HEALTH_PING_ENABLED: z
    .string()
    .optional()
    .transform((v) => (v == null || v === '' ? true : v === 'true')),
  /** Interval between self-pings (default 5 minutes). */
  HEALTH_PING_INTERVAL_MS: z.coerce.number().int().positive().default(5 * 60 * 1000),
});

export type Env = z.infer<typeof envSchema>;

let cachedEnv: Env | null = null;

export function loadEnv(overrides?: Partial<Record<keyof Env, string | number | boolean>>): Env {
  const raw: Record<string, string | undefined> = {
    ...(process.env as Record<string, string | undefined>),
  };
  if (overrides) {
    for (const [key, value] of Object.entries(overrides)) {
      if (value === undefined) continue;
      raw[key] = String(value);
    }
  }
  const merged = normalizeStorageEnv(raw);
  const parsed = envSchema.safeParse(merged);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${details}`);
  }
  cachedEnv = parsed.data;
  return cachedEnv;
}

export function getEnv(): Env {
  if (!cachedEnv) {
    return loadEnv();
  }
  return cachedEnv;
}

export function isProduction(): boolean {
  return getEnv().NODE_ENV === 'production';
}

export function isTest(): boolean {
  return getEnv().NODE_ENV === 'test';
}

export function getCorsOrigins(): string[] {
  const { CORS_ORIGINS, FRONTEND_URL } = getEnv();
  if (CORS_ORIGINS) {
    return CORS_ORIGINS.split(',').map((o) => o.trim()).filter(Boolean);
  }
  return [FRONTEND_URL];
}
