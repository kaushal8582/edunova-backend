import { describe, expect, it } from 'vitest';
import { UserRole } from '../shared/constants';
import {
  buildApp,
  createUserDirect,
  expectOk,
  login,
} from '../../test/helpers';
import request from 'supertest';
import {
  getObjectStorage,
  LocalObjectStorage,
  setObjectStorage,
} from '../../infrastructure/storage';
import { setOcrProvider } from './ocr';
import { StubOcrProvider } from './ocr/stub.ocr';
import { PDFDocument } from 'pdf-lib';
import sharp from 'sharp';

async function tinyPng(): Promise<Buffer> {
  return sharp({
    create: { width: 200, height: 280, channels: 3, background: '#ffffff' },
  })
    .png()
    .toBuffer();
}

async function tinyPdf(): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([400, 600]);
  page.drawText('Chapter introduction text for testing selection.', { x: 40, y: 500, size: 12 });
  return Buffer.from(await doc.save());
}

describe('Chapter content uploads', () => {
  const app = buildApp();

  it('uploads an image to a chapter and builds pages', async () => {
    setObjectStorage(new LocalObjectStorage(`${process.cwd()}/.storage-test-chapter`));
    setOcrProvider(new StubOcrProvider());

    const password = 'Str0ng!Pass';
    await createUserDirect({
      email: 'chapter-admin@example.com',
      password,
      role: UserRole.SUPER_ADMIN,
    });
    const adminLogin = await login(app, 'chapter-admin@example.com', password);
    const token = adminLogin.body.data.accessToken as string;

    const bookRes = await request(app)
      .post('/api/v1/admin/books')
      .set('Authorization', `Bearer ${token}`)
      .send({ title: 'Chapter Upload Book', authors: ['A'], accessType: 'FREE' });
    expectOk(bookRes, 201);
    const bookId = bookRes.body.data.id as string;

    const versionRes = await request(app)
      .post(`/api/v1/admin/books/${bookId}/versions`)
      .set('Authorization', `Bearer ${token}`)
      .send({});
    expectOk(versionRes, 201);
    const versionId = versionRes.body.data.id as string;

    const chapterRes = await request(app)
      .post(`/api/v1/admin/books/${bookId}/versions/${versionId}/chapters`)
      .set('Authorization', `Bearer ${token}`)
      .send({ title: 'Intro', chapterNumber: 1, order: 1, level: 1 });
    expectOk(chapterRes, 201);
    const chapterId = chapterRes.body.data.id as string;

    const png = await tinyPng();
    const urls = await request(app)
      .post(`/api/v1/admin/books/${bookId}/chapters/${chapterId}/content/upload-urls`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        files: [
          {
            type: 'IMAGE',
            originalFileName: 'page1.png',
            mimeType: 'image/png',
            sizeBytes: png.length,
          },
        ],
      });
    expectOk(urls, 200);
    const upload = urls.body.data.uploads[0];

    await getObjectStorage().putObject({
      key: upload.storageKey,
      body: png,
      contentType: 'image/png',
    });

    const complete = await request(app)
      .post(`/api/v1/admin/books/${bookId}/chapters/${chapterId}/content/complete-upload`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        files: [{ sourceFileId: upload.sourceFileId, storageKey: upload.storageKey }],
      });
    expectOk(complete, 200);

    const pages = await request(app)
      .get(`/api/v1/admin/books/${bookId}/chapters/${chapterId}/pages`)
      .set('Authorization', `Bearer ${token}`);
    expectOk(pages, 200);
    expect(pages.body.data.pages.length).toBeGreaterThanOrEqual(1);

    const content = await request(app)
      .get(`/api/v1/admin/books/${bookId}/chapters/${chapterId}/content`)
      .set('Authorization', `Bearer ${token}`);
    expectOk(content, 200);
    expect(content.body.data.sourceFiles.length).toBe(1);
    expect(content.body.data.sourceFiles[0].type).toBe('IMAGE');
    expect(content.body.data.hasFinalPdf).toBe(true);
  });

  it('accepts PDF upload-urls for a chapter', async () => {
    setObjectStorage(new LocalObjectStorage(`${process.cwd()}/.storage-test-chapter`));
    const password = 'Str0ng!Pass';
    await createUserDirect({
      email: 'chapter-pdf-admin@example.com',
      password,
      role: UserRole.CONTENT_ADMIN,
    });
    const adminLogin = await login(app, 'chapter-pdf-admin@example.com', password);
    const token = adminLogin.body.data.accessToken as string;

    const bookRes = await request(app)
      .post('/api/v1/admin/books')
      .set('Authorization', `Bearer ${token}`)
      .send({ title: 'PDF Chapter Book', authors: ['B'], accessType: 'FREE' });
    expectOk(bookRes, 201);
    const bookId = bookRes.body.data.id as string;
    const versionRes = await request(app)
      .post(`/api/v1/admin/books/${bookId}/versions`)
      .set('Authorization', `Bearer ${token}`)
      .send({});
    expectOk(versionRes, 201);
    const versionId = versionRes.body.data.id as string;
    const chapterRes = await request(app)
      .post(`/api/v1/admin/books/${bookId}/versions/${versionId}/chapters`)
      .set('Authorization', `Bearer ${token}`)
      .send({ title: 'PDF Ch', chapterNumber: 1, order: 1 });
    expectOk(chapterRes, 201);
    const chapterId = chapterRes.body.data.id as string;

    const pdf = await tinyPdf();
    const urls = await request(app)
      .post(`/api/v1/admin/books/${bookId}/chapters/${chapterId}/content/upload-urls`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        files: [
          {
            type: 'PDF',
            originalFileName: 'intro.pdf',
            mimeType: 'application/pdf',
            sizeBytes: pdf.length,
          },
        ],
      });
    expectOk(urls, 200);
    expect(urls.body.data.uploads[0].type).toBe('PDF');
  });
});
