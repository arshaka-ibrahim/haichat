import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { backupStatusSchema, backupSummarySchema } from '@haichat/shared';
import Database from 'better-sqlite3';
import type { FastifyInstance } from 'fastify';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { afterAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { BackupError, preMigrationBackup, stageRestore } from '../src/backup/backup.js';
import { bundledMigrations, openDb } from '../src/db/client.js';
import { owner, sessionCookie, TEST_SETUP_CODE } from './helpers.js';

const tmp = mkdtempSync(join(tmpdir(), 'haichat-backup-'));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));
const freshDir = () => join(tmp, `d-${Date.now()}-${Math.random().toString(36).slice(2)}`);

async function start(dataDir: string, restart = () => {}) {
  const app = await buildApp({ dataDir, webDir: null }, { setupCode: TEST_SETUP_CODE, onSetupCode: () => {}, restart });
  await app.ready();
  return app;
}

async function login(app: FastifyInstance) {
  const setup = await app.inject({
    method: 'POST',
    url: '/api/setup/owner',
    payload: { ...owner, setupCode: TEST_SETUP_CODE },
  });
  if (setup.statusCode === 200) return { cookie: sessionCookie(setup) };
  const res = await app.inject({
    method: 'POST',
    url: '/api/auth/login',
    payload: { email: owner.email, password: owner.password },
  });
  return { cookie: sessionCookie(res) };
}

const productNames = async (app: FastifyInstance, headers: { cookie: string }) =>
  (await app.inject({ method: 'GET', url: '/api/products', headers })).json().map((p: { name: string }) => p.name);

describe('backup & pemulihan lewat API', () => {
  it('unduh backup, ubah data, pulihkan, mulai ulang: data kembali dan data lama disimpan', async () => {
    const dir = freshDir();
    let restarted = 0;
    let app = await start(dir, () => restarted++);
    const headers = await login(app);
    mkdirSync(join(dir, 'wa'), { recursive: true });
    writeFileSync(join(dir, 'wa', 'creds.json'), '{"uji":true}');
    const mediaName = `${'a'.repeat(32)}.jpg`;
    writeFileSync(join(dir, 'media', mediaName), 'gambar');

    const product = (name: string) => ({
      name,
      description: '',
      categoryId: null,
      status: 'active',
      options: [],
      variants: [{ optionValues: {}, sku: null, price: 10_000, stock: null, active: true }],
    });
    await app.inject({ method: 'POST', url: '/api/products', headers, payload: product('Sebelum Backup') });

    const dl = await app.inject({ method: 'GET', url: '/api/backup/download?wa=1', headers });
    expect(dl.statusCode).toBe(200);
    expect(dl.headers['content-disposition']).toMatch(/^attachment; filename="haichat-backup-.*\.zip"$/);
    const files = unzipSync(new Uint8Array(dl.rawPayload));
    expect(Object.keys(files).sort()).toEqual([
      'app.db',
      'manifest.json',
      `media/${mediaName}`,
      'secret.key',
      'wa/creds.json',
    ]);
    expect(JSON.parse(strFromU8(files['manifest.json'] as Uint8Array))).toMatchObject({
      app: 'haichat',
      migrations: bundledMigrations(),
      includesSecretKey: true,
      includesWhatsapp: true,
    });

    await app.inject({ method: 'POST', url: '/api/products', headers, payload: product('Setelah Backup') });
    writeFileSync(join(dir, 'wa', 'creds.json'), '{"uji":false}');
    rmSync(join(dir, 'media', mediaName));

    const restore = await app.inject({
      method: 'POST',
      url: '/api/backup/restore',
      headers: { ...headers, 'content-type': 'application/zip' },
      payload: dl.rawPayload,
    });
    expect(restore.statusCode, restore.body).toBe(200);
    expect(backupSummarySchema.parse(restore.json()).includesWhatsapp).toBe(true);
    const status = backupStatusSchema.parse(
      (await app.inject({ method: 'GET', url: '/api/backup/status', headers })).json(),
    );
    expect(status.pendingRestore).not.toBeNull();

    // Sebelum dimulai ulang, data yang berjalan belum berubah.
    expect(await productNames(app, headers)).toContain('Setelah Backup');
    const res = await app.inject({ method: 'POST', url: '/api/backup/restart', headers });
    expect(res.statusCode).toBe(200);
    await new Promise((r) => setTimeout(r, 20));
    expect(restarted).toBe(1);
    await app.close();

    app = await start(dir);
    const again = await login(app);
    expect(await productNames(app, again)).toEqual(['Sebelum Backup']);
    expect(readFileSync(join(dir, 'wa', 'creds.json'), 'utf8')).toBe('{"uji":true}');
    expect(readFileSync(join(dir, 'media', mediaName), 'utf8')).toBe('gambar');
    const kept = readdirSync(join(dir, 'backups')).filter((n) => n.startsWith('sebelum-pulihkan-'));
    expect(kept).toHaveLength(1);
    expect(existsSync(join(dir, 'backups', kept[0] as string, 'app.db'))).toBe(true);
    expect(existsSync(join(dir, 'restore-pending'))).toBe(false);
    await app.close();
  });

  it('backup tanpa sesi WhatsApp tidak menimpa sesi yang ada; hanya pemilik; mulai ulang tanpa pemulihan ditolak', async () => {
    const dir = freshDir();
    const app = await start(dir);
    const headers = await login(app);
    mkdirSync(join(dir, 'wa'), { recursive: true });
    writeFileSync(join(dir, 'wa', 'creds.json'), 'sesi');
    const dl = await app.inject({ method: 'GET', url: '/api/backup/download', headers });
    expect(Object.keys(unzipSync(new Uint8Array(dl.rawPayload)))).not.toContain('wa/creds.json');
    expect((await app.inject({ method: 'GET', url: '/api/backup/download' })).statusCode).toBe(401);
    expect((await app.inject({ method: 'POST', url: '/api/backup/restart', headers })).statusCode).toBe(400);

    await app.inject({
      method: 'POST',
      url: '/api/backup/restore',
      headers: { ...headers, 'content-type': 'application/zip' },
      payload: dl.rawPayload,
    });
    await app.inject({ method: 'DELETE', url: '/api/backup/restore', headers });
    const status = backupStatusSchema.parse(
      (await app.inject({ method: 'GET', url: '/api/backup/status', headers })).json(),
    );
    expect(status.pendingRestore).toBeNull();
    await app.close();
  });
});

describe('pemeriksaan file backup', () => {
  const dir = freshDir();
  const sqliteBytes = () => {
    const f = join(tmp, `db-${Math.random()}.db`);
    const db = new Database(f);
    db.exec('create table t (x)');
    db.close();
    return new Uint8Array(readFileSync(f));
  };
  const manifest = (extra = {}) =>
    strToU8(
      JSON.stringify({
        app: 'haichat',
        format: 1,
        appVersion: '9.9.9',
        migrations: 1,
        createdAt: '2026-11-29T00:00:00Z',
        includesSecretKey: false,
        includesWhatsapp: false,
        ...extra,
      }),
    );
  const reject = (zip: Uint8Array, message: RegExp) =>
    expect(() => stageRestore(dir, zip, bundledMigrations())).toThrow(message);

  it('menolak file yang bukan zip, bukan backup HaiChat, atau dari versi yang lebih baru', () => {
    reject(strToU8('bukan zip'), /bukan zip backup/);
    reject(zipSync({ 'app.db': sqliteBytes() }), /manifest tidak ada/);
    reject(zipSync({ 'manifest.json': manifest({ app: 'lain' }), 'app.db': sqliteBytes() }), /Bukan file backup/);
    reject(
      zipSync({ 'manifest.json': manifest({ migrations: bundledMigrations() + 1 }), 'app.db': sqliteBytes() }),
      /lebih baru/,
    );
  });

  it('menolak nama berkas berbahaya dan database yang rusak', () => {
    reject(
      zipSync({ 'manifest.json': manifest(), 'app.db': sqliteBytes(), '../luar.txt': strToU8('x') }),
      /tidak dikenal/,
    );
    reject(zipSync({ 'manifest.json': manifest(), 'app.db': sqliteBytes(), 'wa/../x': strToU8('x') }), /tidak dikenal/);
    reject(
      zipSync({ 'manifest.json': manifest(), 'app.db': sqliteBytes(), 'media/x.html': strToU8('x') }),
      /tidak dikenal/,
    );
    reject(zipSync({ 'manifest.json': manifest(), 'app.db': strToU8('bukan sqlite') }), /rusak/);
    expect(existsSync(join(dir, 'restore-pending', 'app.db'))).toBe(false);
  });

  it('kesalahan backup bertipe BackupError (dikirim ke pengguna apa adanya)', () => {
    expect(() => stageRestore(dir, strToU8('x'), 1)).toThrow(BackupError);
  });
});

/**
 * Isi SQL migrasi terakhir. Tes di bawah mengandalkan migrasi terakhir berupa ALTER TABLE ... ADD, CREATE TABLE,
 * atau pembangunan ulang tabel (CREATE TABLE `__new_x` lalu RENAME), yang aman dijalankan ulang.
 */
function lastMigrationSql(): string {
  const folder = join(import.meta.dirname, '..', 'drizzle');
  const journal = JSON.parse(readFileSync(join(folder, 'meta', '_journal.json'), 'utf8'));
  const sql = readFileSync(join(folder, `${journal.entries.at(-1).tag}.sql`), 'utf8');
  if (!/ALTER TABLE `\w+` ADD `\w+`|CREATE TABLE `\w+`/.test(sql)) {
    throw new Error('Sesuaikan tes: migrasi terakhir bukan penambahan kolom/tabel atau pembangunan ulang tabel');
  }
  return sql;
}

describe('backup otomatis sebelum pembaruan database', () => {
  it('membuat salinan saat ada migrasi baru, menyimpan 5 terbaru', () => {
    const dir = freshDir();
    openDb(dir).sqlite.close();
    // Tiru versi lama: hapus catatan migrasi terakhir dan kolom yang dibawanya.
    const raw = new Database(join(dir, 'app.db'));
    raw.exec('delete from __drizzle_migrations where rowid = (select max(rowid) from __drizzle_migrations)');
    // Batalkan kolom yang ditambahkan migrasi terakhir, supaya database tampak seperti versi sebelumnya.
    const sql = lastMigrationSql();
    for (const [, table, column] of sql.matchAll(/ALTER TABLE `(\w+)` ADD `(\w+)`/g)) {
      raw.exec(`alter table ${table} drop column ${column}`);
    }
    // Tabel baru dibuang dalam urutan terbalik supaya tabel anak (foreign key) lebih dulu.
    // Tabel sementara `__new_x` dari pembangunan ulang tabel tidak perlu dibuang: tabel itu sudah di-RENAME.
    for (const [, table] of [...sql.matchAll(/CREATE TABLE `(\w+)`/g)].reverse()) {
      if (!table?.startsWith('__new_')) raw.exec(`drop table ${table}`);
    }
    raw.close();

    const logs: string[] = [];
    const db = openDb(dir, (m) => logs.push(m));
    expect(logs.some((l) => l.includes('Backup otomatis sebelum pembaruan'))).toBe(true);
    const copies = readdirSync(join(dir, 'backups')).filter((n) => n.startsWith('sebelum-pembaruan-'));
    expect(copies).toHaveLength(1);

    for (let i = 0; i < 6; i++) preMigrationBackup(dir, db.sqlite, new Date(Date.UTC(2026, 10, 1, 0, i)));
    expect(readdirSync(join(dir, 'backups')).filter((n) => n.startsWith('sebelum-pembaruan-'))).toHaveLength(5);
    db.sqlite.close();

    // Tanpa migrasi baru: tidak ada salinan tambahan.
    const quiet: string[] = [];
    openDb(dir, (m) => quiet.push(m)).sqlite.close();
    expect(quiet).toEqual([]);
  });

  it('pembangunan ulang tabel saat migrasi tidak memutus relasi pesanan ke varian', () => {
    const dir = freshDir();
    openDb(dir).sqlite.close();
    const raw = new Database(join(dir, 'app.db'));
    const t = '2026-11-01T00:00:00.000Z';
    raw.exec(`
      insert into products (id, name, status, options, created_at, updated_at) values (1, 'Kue', 'active', '[]', '${t}', '${t}');
      insert into variants (id, product_id, position, option_values, price, active) values (7, 1, 0, '{}', 10000, 1);
      insert into orders (id, status, customer_name, subtotal, created_by, history, created_at, updated_at)
        values (1, 'BARU', 'Uji', 10000, 'staff', '[]', '${t}', '${t}');
      insert into order_items (order_id, variant_id, product_name, variant_label, price, quantity)
        values (1, 7, 'Kue', 'Standar', 10000, 1);
    `);
    // Jalankan ulang migrasi pembangunan ulang tabel varian beserta migrasi sesudahnya.
    const folder = join(import.meta.dirname, '..', 'drizzle');
    const entries: { tag: string; when: number }[] = JSON.parse(
      readFileSync(join(folder, 'meta', '_journal.json'), 'utf8'),
    ).entries;
    const sqlOf = (tag: string) => readFileSync(join(folder, `${tag}.sql`), 'utf8');
    const rebuild = entries.findIndex((e) => sqlOf(e.tag).includes('RENAME TO `variants`'));
    expect(rebuild).toBeGreaterThan(-1);
    raw.prepare('delete from __drizzle_migrations where created_at >= ?').run(entries[rebuild]?.when);
    // Kolom yang ditambahkan migrasi sesudahnya dibuang dulu supaya bisa ditambahkan lagi.
    for (const e of entries.slice(rebuild + 1)) {
      for (const [, table, column] of sqlOf(e.tag).matchAll(/ALTER TABLE `(\w+)` ADD `(\w+)`/g)) {
        raw.exec(`alter table ${table} drop column ${column}`);
      }
    }
    raw.close();

    const db = openDb(dir, () => {});
    expect(db.sqlite.prepare('select variant_id from order_items').get()).toEqual({ variant_id: 7 });
    expect(db.sqlite.pragma('foreign_keys', { simple: true })).toBe(1);
    db.sqlite.close();
  });
});
