import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import { createApp } from './app';
import { connectDatabase, disconnectDatabase } from './config/database';
import { loadEnv } from './config/env';
import { connectRedis, disconnectRedis } from './config/redis';
import { closeSocketServer, initSocketServer } from './infrastructure/realtime/socket';
import { describeObjectStorage, getObjectStorage } from './infrastructure/storage';
import { startHealthPingJob, stopHealthPingJob } from './jobs/health-ping.job';
import { reconcileQuizStartReminders } from './modules/quiz/services/quiz-start-reminder.service';
import { reconcileExpiredQuizAttempts } from './modules/quiz/workers/quiz-deadline.processor';

async function main(): Promise<void> {
  const env = loadEnv();
  await connectDatabase();
  await connectRedis();

  // Eagerly init storage so misconfigured R2 fails at boot, not on first upload.
  const storage = getObjectStorage();
  console.info(`[server] object storage: ${describeObjectStorage()} (provider=${storage.providerName})`);

  const app = createApp();
  const httpServer = createServer(app);
  initSocketServer(httpServer);

  // Run an initial recovery sweep on server startup + periodic fallback if worker isn't running separately.
  void reconcileExpiredQuizAttempts().catch((err) => {
    console.warn('[server:quiz-reconcile] startup sweep failed:', err instanceof Error ? err.message : err);
  });
  void reconcileQuizStartReminders().catch((err) => {
    console.warn(
      '[server:quiz-start-reminder] startup sweep failed:',
      err instanceof Error ? err.message : err
    );
  });
  const reconcileTimer = setInterval(() => {
    void reconcileExpiredQuizAttempts().catch(() => {});
    void reconcileQuizStartReminders().catch(() => {});
  }, env.QUIZ_RECONCILE_INTERVAL_MS);

  httpServer.listen(env.PORT, '0.0.0.0', () => {
    console.info(`[server] listening on port ${env.PORT} (${env.NODE_ENV}) with Socket.IO`);
    console.info(`[server] Local:   http://localhost:${env.PORT}`);
    const nets = networkInterfaces();
    const lanIps = Object.values(nets)
      .flat()
      .filter((net): net is NonNullable<typeof net> => Boolean(net && net.family === 'IPv4' && !net.internal))
      .map((net) => net.address);
    for (const ip of lanIps) {
      console.info(`[server] Network: http://${ip}:${env.PORT}`);
    }
    startHealthPingJob();
  });

  const shutdown = async (signal: string) => {
    console.info(`[server] received ${signal}, shutting down`);
    stopHealthPingJob();
    clearInterval(reconcileTimer);
    await closeSocketServer();
    httpServer.close(async () => {
      await disconnectRedis();
      await disconnectDatabase();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

main().catch((error) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error('[server] failed to start:', message);
  if (error instanceof Error && error.stack) {
    console.error(error.stack);
  }
  process.exit(1);
});
