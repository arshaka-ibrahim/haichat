import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import * as schema from './schema.js';

// Folder migrasi ada di apps/server/drizzle. Dari src/db/ (dev) naik dua tingkat, dari dist/ (build) naik satu.
const migrationsFolder = fileURLToPath(
  new URL(import.meta.url.includes('/dist/') ? '../drizzle' : '../../drizzle', import.meta.url),
);

export type Db = ReturnType<typeof openDb>;

/** `dataDir` = ':memory:' untuk tes. */
export function openDb(dataDir: string) {
  let file = ':memory:';
  if (dataDir !== ':memory:') {
    mkdirSync(dataDir, { recursive: true });
    file = join(dataDir, 'app.db');
  }
  const sqlite = new Database(file);
  // WAL: pembaca tidak menghalangi penulis. busy_timeout mencegah error "database is locked" sesaat.
  sqlite.pragma('journal_mode = WAL');
  sqlite.pragma('busy_timeout = 5000');
  sqlite.pragma('foreign_keys = ON');
  const db = drizzle(sqlite, { schema });
  migrate(db, { migrationsFolder });
  return { db, sqlite };
}
