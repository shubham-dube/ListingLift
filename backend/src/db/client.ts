import postgres from 'postgres';
import { drizzle, type PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as schema from './schema';

export type Db = PostgresJsDatabase<typeof schema>;
export interface DbHandle {
  db: Db;
  sql: postgres.Sql;
  close(): Promise<void>;
}

export interface DbOptions {
  url: string;
  poolMax: number;
  ssl?: boolean;
}

export function createDb({ url, poolMax, ssl }: DbOptions): DbHandle {
  const sql = postgres(url, {
    max: poolMax,
    // Supabase transaction pooler (PgBouncer) does not support prepared statements.
    prepare: false,
    ssl: ssl ? 'require' : undefined,
    idle_timeout: 30,
    connect_timeout: 10,
    onnotice: () => undefined,
  });
  return { db: drizzle(sql, { schema }), sql, close: () => sql.end({ timeout: 5 }) };
}
