import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { getCorsOrigins, getEnv, isProduction } from './config/env';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import authRoutes from './modules/auth/routes/auth.routes';
import profileRoutes from './modules/users/routes/profile.routes';
import adminUserRoutes from './modules/admin/routes/admin-user.routes';
import adminEbookRoutes from './modules/ebooks/routes/admin-ebook.routes';
import adminAcademicRoutes from './modules/pyq/routes/admin-academic.routes';
import adminQuestionRoutes from './modules/pyq/routes/admin-question.routes';
import adminPyqV2Routes from './modules/pyq/routes/admin-pyq-v2.routes';
import viewerPyqRoutes from './modules/pyq/routes/viewer-pyq.routes';
import viewerPyqV2Routes from './modules/pyq/routes/viewer-pyq-v2.routes';
import practiceRoutes from './modules/pyq/routes/practice.routes';
import mePyqRoutes from './modules/pyq/routes/me-pyq.routes';
import adminQuizRoutes from './modules/quiz/routes/admin-quiz.routes';
import studentQuizRoutes from './modules/quiz/routes/student-quiz.routes';
import notificationRoutes from './modules/notifications/routes/notification.routes';
import {
  booksRouter,
  categoriesRouter,
  meBooksRouter,
  meLibraryRouter,
} from './modules/ebooks/routes/viewer-ebook.routes';
import localStorageRoutes from './routes/local-storage.routes';

export function createApp() {
  const app = express();
  const env = getEnv();

  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );

  app.use(
    cors({
      origin: getCorsOrigins(),
      credentials: true,
    })
  );

  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: false }));
  app.use(cookieParser());

  app.get('/health', (_req, res) => {
    res.status(200).json({
      success: true,
      message: 'OK',
      data: {
        status: 'healthy',
        env: env.NODE_ENV,
        uptime: process.uptime(),
        timestamp: new Date().toISOString(),
      },
    });
  });

  app.use('/api/v1/auth', authRoutes);
  app.use('/api/v1/me', profileRoutes);
  app.use('/api/v1/me', notificationRoutes);
  app.use('/api/v1/me', meLibraryRouter);
  app.use('/api/v1/me', mePyqRoutes);
  app.use('/api/v1/me/books', meBooksRouter);
  app.use('/api/v1/admin', adminUserRoutes);
  app.use('/api/v1/admin', adminEbookRoutes);
  app.use('/api/v1/admin', adminAcademicRoutes);
  app.use('/api/v1/admin', adminPyqV2Routes);
  app.use('/api/v1/admin', adminQuestionRoutes);
  app.use('/api/v1/admin', adminQuizRoutes);
  app.use('/api/v1/student', studentQuizRoutes);
  app.use('/api/v1/pyqs', viewerPyqV2Routes);
  app.use('/api/v1/pyq', viewerPyqRoutes);
  app.use('/api/v1/practice', practiceRoutes);
  app.use('/api/v1/books', booksRouter);
  app.use('/api/v1/categories', categoriesRouter);
  app.use('/api/v1/storage/local', localStorageRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  if (isProduction()) {
    // Production-ready marker for ops checks.
  }

  return app;
}
