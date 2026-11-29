import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { BackupManifest, BackupSummary } from '@haichat/shared';
import Database from 'better-sqlite3';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { MEDIA_NAME } from '../media/store.js';
import { appVersion } from '../version.js';

// Backup = satu zip berisi manifest, salinan database, secret.key, dan (opsional) sesi WhatsApp.
// Pemulihan tidak dilakukan saat server berjalan: berkas disiapkan di restore-pending/, lalu diterapkan
// saat server mulai lagi, sebelum database dibuka.

export const BACKUP_FORMAT = 1;
const PENDING_DIR = 'restore-pending';
const BACKUPS_DIR = 'backups';
const KEEP_AUTO_BACKUPS = 5;
// Nama berkas sesi Baileys: huruf, angka, dan beberapa tanda. Tanpa garis miring atau "..", jadi aman diekstrak.
const WA_FILE = /^wa\/[A-Za-z0-9._@=+-]+$/;
const SQLITE_HEADER = 'SQLite format 3\0';

export class BackupError extends Error {}

const stamp = (d = new Date()) => d.toISOString().replace(/[:.]/g, '-').slice(0, 19);

/** Salinan database yang konsisten walau server sedang menulis (WAL). */
export function snapshotDatabase(sqlite: Database.Database, dest: string) {
  rmSync(dest, { force: true });
  sqlite.prepare('VACUUM INTO ?').run(dest);
}

export function appliedMigrations(sqlite: Database.Database): number {
  const table = sqlite
    .prepare("select name from sqlite_master where type = 'table' and name = '__drizzle_migrations'")
    .get();
  if (!table) return 0;
  return (sqlite.prepare('select count(*) as n from __drizzle_migrations').get() as { n: number }).n;
}

export function createBackupArchive(opts: {
  sqlite: Database.Database;
  dataDir: string;
  includeWhatsapp: boolean;
  now?: Date;
}): { bytes: Uint8Array; fileName: string } {
  const now = opts.now ?? new Date();
  const tmp = join(tmpdir(), `haichat-backup-${process.pid}-${Date.now()}.db`);
  snapshotDatabase(opts.sqlite, tmp);
  try {
    const files: Record<string, Uint8Array> = { 'app.db': readFileSync(tmp) };
    const keyFile = join(opts.dataDir, 'secret.key');
    const hasKey = existsSync(keyFile);
    if (hasKey) files['secret.key'] = readFileSync(keyFile);
    // Gambar chat selalu ikut: tanpa berkasnya, pesan bergambar di inbox kosong setelah dipulihkan.
    const mediaDir = join(opts.dataDir, 'media');
    if (existsSync(mediaDir)) {
      for (const name of readdirSync(mediaDir)) {
        if (MEDIA_NAME.test(name)) files[`media/${name}`] = readFileSync(join(mediaDir, name));
      }
    }
    const waDir = join(opts.dataDir, 'wa');
    let waFiles = 0;
    if (opts.includeWhatsapp && existsSync(waDir)) {
      for (const name of readdirSync(waDir)) {
        const path = join(waDir, name);
        if (!statSync(path).isFile() || !WA_FILE.test(`wa/${name}`)) continue;
        files[`wa/${name}`] = readFileSync(path);
        waFiles++;
      }
    }
    const manifest: BackupManifest = {
      app: 'haichat',
      format: BACKUP_FORMAT,
      appVersion,
      migrations: appliedMigrations(opts.sqlite),
      createdAt: now.toISOString(),
      includesSecretKey: hasKey,
      includesWhatsapp: waFiles > 0,
    };
    files['manifest.json'] = strToU8(JSON.stringify(manifest, null, 2));
    return { bytes: zipSync(files, { level: 6 }), fileName: `haichat-backup-${stamp(now)}.zip` };
  } finally {
    rmSync(tmp, { force: true });
  }
}

function readManifest(files: Record<string, Uint8Array>): BackupManifest {
  const raw = files['manifest.json'];
  if (!raw) throw new BackupError('Bukan file backup HaiChat (manifest tidak ada)');
  let m: BackupManifest;
  try {
    m = JSON.parse(strFromU8(raw));
  } catch {
    throw new BackupError('Manifest backup rusak');
  }
  if (m.app !== 'haichat') throw new BackupError('Bukan file backup HaiChat');
  if (m.format !== BACKUP_FORMAT) throw new BackupError('Format backup tidak dikenal');
  return m;
}

/**
 * Periksa backup lalu siapkan untuk dipulihkan saat server mulai ulang.
 * `currentMigrations`: backup dari versi yang lebih baru (skema lebih maju) ditolak.
 */
export function stageRestore(dataDir: string, zip: Uint8Array, currentMigrations: number): BackupSummary {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(zip);
  } catch {
    throw new BackupError('File bukan zip backup yang valid');
  }
  const manifest = readManifest(files);
  for (const name of Object.keys(files)) {
    if (name.endsWith('/')) continue;
    const media = name.startsWith('media/') && MEDIA_NAME.test(name.slice(6));
    if (!['manifest.json', 'app.db', 'secret.key'].includes(name) && !WA_FILE.test(name) && !media) {
      throw new BackupError(`Isi backup tidak dikenal: ${name}`);
    }
  }
  const db = files['app.db'];
  if (!db || strFromU8(db.subarray(0, 16)) !== SQLITE_HEADER) throw new BackupError('Database di backup rusak');
  if (manifest.migrations > currentMigrations) {
    throw new BackupError(
      `Backup dibuat oleh HaiChat yang lebih baru (versi ${manifest.appVersion}). Perbarui HaiChat dulu, lalu pulihkan.`,
    );
  }

  const pending = join(dataDir, PENDING_DIR);
  rmSync(pending, { recursive: true, force: true });
  mkdirSync(join(pending, 'wa'), { recursive: true });
  mkdirSync(join(pending, 'media'), { recursive: true });
  for (const [name, data] of Object.entries(files)) {
    if (!name.endsWith('/')) writeFileSync(join(pending, name), data);
  }
  // Pastikan database bisa dibuka dan utuh sebelum dianggap siap.
  try {
    const check = new Database(join(pending, 'app.db'), { readonly: true });
    const ok = (check.prepare('pragma integrity_check').get() as { integrity_check: string }).integrity_check;
    check.close();
    if (ok !== 'ok') throw new Error(ok);
  } catch {
    rmSync(pending, { recursive: true, force: true });
    throw new BackupError('Database di backup rusak');
  }
  return summaryOf(manifest);
}

function summaryOf(m: BackupManifest): BackupSummary {
  return {
    createdAt: m.createdAt,
    appVersion: m.appVersion,
    includesSecretKey: m.includesSecretKey,
    includesWhatsapp: m.includesWhatsapp,
  };
}

export function pendingRestore(dataDir: string): BackupSummary | null {
  const file = join(dataDir, PENDING_DIR, 'manifest.json');
  if (!existsSync(file)) return null;
  try {
    return summaryOf(readManifest({ 'manifest.json': readFileSync(file) }));
  } catch {
    return null;
  }
}

export function cancelRestore(dataDir: string) {
  rmSync(join(dataDir, PENDING_DIR), { recursive: true, force: true });
}

/**
 * Dipanggil saat server mulai, sebelum database dibuka. Data lama dipindah ke backups/sebelum-pulihkan-<waktu>/,
 * jadi pemulihan yang keliru masih bisa dibatalkan dengan menyalin balik.
 */
export function applyPendingRestore(dataDir: string, now = new Date()): string | null {
  const pending = join(dataDir, PENDING_DIR);
  if (!existsSync(join(pending, 'manifest.json'))) return null;
  const manifest = readManifest({ 'manifest.json': readFileSync(join(pending, 'manifest.json')) });
  const previous = join(dataDir, BACKUPS_DIR, `sebelum-pulihkan-${stamp(now)}`);
  mkdirSync(previous, { recursive: true });

  const move = (from: string, to: string) => {
    if (existsSync(from)) renameSync(from, to);
  };
  for (const f of ['app.db', 'app.db-wal', 'app.db-shm']) move(join(dataDir, f), join(previous, f));
  if (manifest.includesSecretKey) move(join(dataDir, 'secret.key'), join(previous, 'secret.key'));
  // Backup tanpa sesi WhatsApp tidak menyentuh sesi yang ada.
  if (manifest.includesWhatsapp) move(join(dataDir, 'wa'), join(previous, 'wa'));
  move(join(dataDir, 'media'), join(previous, 'media'));

  renameSync(join(pending, 'app.db'), join(dataDir, 'app.db'));
  if (manifest.includesSecretKey) renameSync(join(pending, 'secret.key'), join(dataDir, 'secret.key'));
  if (manifest.includesWhatsapp) cpSync(join(pending, 'wa'), join(dataDir, 'wa'), { recursive: true });
  cpSync(join(pending, 'media'), join(dataDir, 'media'), { recursive: true });
  rmSync(pending, { recursive: true, force: true });
  return previous;
}

/** Salinan otomatis sebelum migrasi database (saat memperbarui HaiChat). Hanya 5 terbaru yang disimpan. */
export function preMigrationBackup(dataDir: string, sqlite: Database.Database, now = new Date()): string {
  const dir = join(dataDir, BACKUPS_DIR);
  mkdirSync(dir, { recursive: true });
  const dest = join(dir, `sebelum-pembaruan-${stamp(now)}.db`);
  snapshotDatabase(sqlite, dest);
  const auto = readdirSync(dir)
    .filter((n) => n.startsWith('sebelum-pembaruan-') && n.endsWith('.db'))
    .sort();
  for (const old of auto.slice(0, Math.max(0, auto.length - KEEP_AUTO_BACKUPS)))
    rmSync(join(dir, old), { force: true });
  return dest;
}

export function listAutoBackups(dataDir: string) {
  const dir = join(dataDir, BACKUPS_DIR);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .sort()
    .reverse()
    .map((name) => {
      const s = statSync(join(dir, name));
      return { name, size: s.isFile() ? s.size : null, createdAt: s.mtime.toISOString() };
    });
}
