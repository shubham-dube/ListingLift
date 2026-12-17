import path from 'node:path';
import { fileURLToPath } from 'node:url';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';

/** Applies committed SQL migrations. Uses the direct (non-pooled) connection when given. */
export async function runMigrations(url: string, migrationsFolder = defaultFolder()): Promise<void> {
  const sql = postgres(url, { max: 1, onnotice: () => undefined });
  try {
    await migrate(drizzle(sql), { migrationsFolder });
  } finally {
    await sql.end({ timeout: 5 });
  }
}

function defaultFolder(): string {
  // src/db/migrate.ts (dev) and dist/migrate.js (prod) both resolve to backend/drizzle.
  const here = path.dirname(fileURLToPath(import.meta.url));
  return here.endsWith(path.join('src', 'db')) ? path.resolve(here, '../../drizzle') : path.resolve(here, '../drizzle');
}

const isEntry = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isEntry) {
  const url = process.env.DATABASE_MIGRATION_URL ?? process.env.DATABASE_URL;
  if (!url) {
    console.error('DATABASE_MIGRATION_URL or DATABASE_URL is required');
    process.exit(1);
  }
  runMigrations(url)
    .then(() => console.log('migrations applied'))
    .catch((error: unknown) => {
      console.error('migration failed', error);
      process.exit(1);
    });
}
