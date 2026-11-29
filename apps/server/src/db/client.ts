import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { appliedMigrations, applyPendingRestore, preMigrationBackup } from '../backup/backup.js';
import * as schema from './schema.js';

// Folder migrasi ada di apps/server/drizzle. Dari src/db/ (dev) naik dua tingkat, dari dist/ (build) naik satu.
const migrationsFolder = fileURLToPath(
  new URL(import.meta.url.includes('/dist/') ? '../drizzle' : '../../drizzle', import.meta.url),
);

export type Db = ReturnType<typeof openDb>;

/** Jumlah migrasi yang dibawa versi aplikasi ini. */
export function bundledMigrations(): number {
  const journal = JSON.parse(readFileSync(join(migrationsFolder, 'meta', '_journal.json'), 'utf8'));
  return journal.entries.length;
}

/** `dataDir` = ':memory:' untuk tes. `log` menerima kabar pemulihan & backup otomatis saat mulai. */
export function openDb(dataDir: string, log: (msg: string) => void = () => {}) {
  let file = ':memory:';
  if (dataDir !== ':memory:') {
    mkdirSync(dataDir, { recursive: true });
    const previous = applyPendingRestore(dataDir);
    if (previous) log(`Backup dipulihkan. Data sebelumnya disimpan di ${previous}`);
    file = join(dataDir, 'app.db');
  }
  const existed = file !== ':memory:' && existsSync(file);
  const sqlite = new Database(file);
  // WAL: pembaca tidak menghalangi penulis. busy_timeout mencegah error "database is locked" sesaat.
  sqlite.pragma('journal_mode = WAL');
  sqlite.pragma('busy_timeout = 5000');
  const db = drizzle(sqlite, { schema });
  // Pembaruan membawa migrasi baru: simpan salinan dulu supaya data bisa dikembalikan bila ada masalah.
  const applied = appliedMigrations(sqlite);
  if (existed && applied > 0 && applied < bundledMigrations()) {
    log(`Backup otomatis sebelum pembaruan database: ${preMigrationBackup(dataDir, sqlite)}`);
  }
  // Migrasi yang membangun ulang tabel (DROP lalu RENAME) memicu ON DELETE di tabel lain bila foreign key aktif.
  // PRAGMA di dalam file migrasi tidak berlaku karena migrasi berjalan dalam transaksi, jadi dimatikan di sini.
  sqlite.pragma('foreign_keys = OFF');
  migrate(db, { migrationsFolder });
  const broken = sqlite.pragma('foreign_key_check') as unknown[];
  if (broken.length) throw new Error(`Migrasi database merusak ${broken.length} relasi data`);
  sqlite.pragma('foreign_keys = ON');
  return { db, sqlite };
}
