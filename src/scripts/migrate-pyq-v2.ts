import { connectDatabase, disconnectDatabase } from '../config/database';
import { loadEnv } from '../config/env';
import { migratePyqToV2 } from '../modules/pyq/migrations/migrate-pyq-v2';

async function main() {
  loadEnv();
  await connectDatabase();
  const report = await migratePyqToV2();
  console.info('[migrate:pyq] Migration complete:', JSON.stringify(report, null, 2));
  await disconnectDatabase();
}

main().catch((err) => {
  console.error('[migrate:pyq] Failed:', err);
  process.exit(1);
});
