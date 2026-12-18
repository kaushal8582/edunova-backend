import { getEnv, isTest } from '../config/env';

let timer: ReturnType<typeof setInterval> | null = null;

function healthUrl(): string {
  const env = getEnv();
  const base =
    env.PUBLIC_API_BASE_URL?.replace(/\/$/, '') || `http://127.0.0.1:${env.PORT}`;
  return `${base}/health`;
}

/** Hits this server's own /health via fetch (keep-alive / liveness ping). */
export async function pingHealthOnce(): Promise<void> {
  const url = healthUrl();
  const started = Date.now();
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(10_000),
    });
    const ms = Date.now() - started;
    if (!res.ok) {
      console.warn(`[health-ping] ${url} → HTTP ${res.status} (${ms}ms)`);
      return;
    }
    console.info(`[health-ping] ${url} → ${res.status} OK (${ms}ms)`);
  } catch (err) {
    console.warn(
      `[health-ping] ${url} failed:`,
      err instanceof Error ? err.message : err
    );
  }
}

/**
 * Starts a recurring self-ping of GET /health.
 * Disabled in test, or when HEALTH_PING_ENABLED=false.
 */
export function startHealthPingJob(): void {
  if (isTest()) return;

  const env = getEnv();
  if (env.HEALTH_PING_ENABLED === false) {
    console.info('[health-ping] disabled (HEALTH_PING_ENABLED=false)');
    return;
  }

  if (timer) return;

  const intervalMs = env.HEALTH_PING_INTERVAL_MS;
  console.info(
    `[health-ping] started — every ${Math.round(intervalMs / 1000)}s → ${healthUrl()}`
  );

  // First ping shortly after boot (avoid racing listen()).
  setTimeout(() => {
    void pingHealthOnce();
  }, 5_000);

  timer = setInterval(() => {
    void pingHealthOnce();
  }, intervalMs);

  if (typeof timer.unref === 'function') timer.unref();
}

export function stopHealthPingJob(): void {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}
