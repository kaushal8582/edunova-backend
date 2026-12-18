import { loadEnv } from '../src/config/env';
import {
  describeObjectStorage,
  getObjectStorage,
  setObjectStorage,
} from '../src/infrastructure/storage';

async function main() {
  loadEnv();
  setObjectStorage(null);
  const storage = getObjectStorage();
  console.log(`[r2-check] provider=${storage.providerName}`);
  console.log(`[r2-check] ${describeObjectStorage()}`);

  const key = `edunova-healthcheck/${Date.now()}.txt`;
  await storage.putObject({
    key,
    body: Buffer.from('edunova-r2-ok'),
    contentType: 'text/plain',
  });
  const meta = await storage.headObject(key);
  if (!meta) throw new Error('headObject returned null after put');
  console.log(`[r2-check] put+head ok size=${meta.sizeBytes}`);

  const signed = await storage.createDownloadUrl({ key, expiresInSeconds: 60 });
  console.log(`[r2-check] signed GET host=${new URL(signed.url).host}`);

  await storage.deleteObject(key);
  console.log('[r2-check] cleanup ok — R2 is ready');
}

main().catch((err) => {
  console.error('[r2-check] FAILED:', err instanceof Error ? err.message : err);
  process.exit(1);
});
