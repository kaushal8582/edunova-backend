import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { getEnv } from '../../config/env';
import type { ObjectStorage, PutObjectInput, SignedUrlResult, StorageObjectMeta } from './storage.interface';

export class S3CompatibleStorage implements ObjectStorage {
  readonly providerName: string;
  private readonly client: S3Client;
  private readonly bucket: string;

  constructor(options?: { providerName?: string }) {
    const env = getEnv();
    this.providerName = options?.providerName ?? env.STORAGE_PROVIDER;
    this.bucket = env.STORAGE_BUCKET!;

    // Cloudflare R2 requires path-style addressing with the account endpoint.
    const forcePathStyle =
      this.providerName === 'r2' ? true : Boolean(env.STORAGE_FORCE_PATH_STYLE);

    if (!env.STORAGE_ENDPOINT) {
      throw new Error(
        `STORAGE_ENDPOINT (or R2_ENDPOINT) is required when STORAGE_PROVIDER=${this.providerName}. Example: https://<ACCOUNT_ID>.r2.cloudflarestorage.com`
      );
    }
    if (!env.STORAGE_ACCESS_KEY_ID || !env.STORAGE_SECRET_ACCESS_KEY) {
      throw new Error(
        `STORAGE_ACCESS_KEY_ID and STORAGE_SECRET_ACCESS_KEY are required when STORAGE_PROVIDER=${this.providerName}`
      );
    }

    try {
      // Fail with a clear message instead of opaque "Invalid URL" from the AWS SDK.
      // eslint-disable-next-line no-new
      new URL(env.STORAGE_ENDPOINT);
    } catch {
      throw new Error(
        `STORAGE_ENDPOINT is not a valid URL: "${env.STORAGE_ENDPOINT}". Use https://<ACCOUNT_ID>.r2.cloudflarestorage.com (no /bucket suffix).`
      );
    }

    // R2 is picky about AWS SDK default flexible checksums on signed URLs.
    const clientConfig = {
      region: env.STORAGE_REGION || 'auto',
      endpoint: env.STORAGE_ENDPOINT,
      forcePathStyle,
      credentials: {
        accessKeyId: env.STORAGE_ACCESS_KEY_ID,
        secretAccessKey: env.STORAGE_SECRET_ACCESS_KEY,
      },
      requestChecksumCalculation: 'WHEN_REQUIRED' as const,
      responseChecksumValidation: 'WHEN_REQUIRED' as const,
    };
    this.client = new S3Client(clientConfig);
  }

  async createUploadUrl(params: {
    key: string;
    contentType: string;
    expiresInSeconds: number;
  }): Promise<SignedUrlResult> {
    const command = new PutObjectCommand({
      Bucket: this.bucket,
      Key: params.key,
      ContentType: params.contentType,
    });
    const url = await getSignedUrl(this.client, command, {
      expiresIn: params.expiresInSeconds,
    });
    return {
      url,
      key: params.key,
      expiresInSeconds: params.expiresInSeconds,
      headers: { 'Content-Type': params.contentType },
    };
  }

  async createDownloadUrl(params: {
    key: string;
    expiresInSeconds: number;
    filename?: string;
    disposition?: 'inline' | 'attachment';
  }): Promise<SignedUrlResult> {
    const mode = params.disposition === 'inline' ? 'inline' : 'attachment';
    const command = new GetObjectCommand({
      Bucket: this.bucket,
      Key: params.key,
      ResponseContentDisposition: params.filename
        ? `${mode}; filename="${params.filename.replace(/"/g, '')}"`
        : undefined,
      ...(params.disposition === 'inline' && params.filename?.toLowerCase().endsWith('.pdf')
        ? { ResponseContentType: 'application/pdf' }
        : {}),
    });
    const url = await getSignedUrl(this.client, command, {
      expiresIn: params.expiresInSeconds,
    });
    return {
      url,
      key: params.key,
      expiresInSeconds: params.expiresInSeconds,
    };
  }

  async headObject(key: string): Promise<StorageObjectMeta | null> {
    try {
      const result = await this.client.send(
        new HeadObjectCommand({ Bucket: this.bucket, Key: key })
      );
      return {
        key,
        sizeBytes: result.ContentLength ?? 0,
        contentType: result.ContentType,
        etag: result.ETag?.replace(/"/g, ''),
        lastModified: result.LastModified,
      };
    } catch (error) {
      const name = (error as { name?: string }).name;
      if (name === 'NotFound' || name === 'NoSuchKey') return null;
      throw error;
    }
  }

  async getObjectBuffer(key: string): Promise<Buffer> {
    const result = await this.client.send(
      new GetObjectCommand({ Bucket: this.bucket, Key: key })
    );
    const stream = result.Body;
    if (!stream) {
      throw new Error(`Empty object body for key ${key}`);
    }
    const bytes = await stream.transformToByteArray();
    return Buffer.from(bytes);
  }

  async putObject(input: PutObjectInput): Promise<StorageObjectMeta> {
    const body = Buffer.isBuffer(input.body) ? input.body : Buffer.from(input.body);
    const result = await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: input.key,
        Body: body,
        ContentType: input.contentType,
      })
    );
    return {
      key: input.key,
      sizeBytes: body.length,
      contentType: input.contentType,
      etag: result.ETag?.replace(/"/g, ''),
      lastModified: new Date(),
    };
  }

  async deleteObject(key: string): Promise<void> {
    await this.client.send(
      new DeleteObjectCommand({ Bucket: this.bucket, Key: key })
    );
  }
}
