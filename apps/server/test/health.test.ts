import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { healthResponseSchema } from '@haichat/shared';
import Database from 'better-sqlite3';
import { afterAll, describe, expect, it } from 'vitest';
import { testApp } from './helpers.js';

const tmp = mkdtempSync(join(tmpdir(), 'haichat-test-'));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

describe('GET /api/health', () => {
  it('membalas status ok sesuai skema bersama', async () => {
    const app = await testApp();
    const res = await app.inject({ method: 'GET', url: '/api/health' });
    await app.close();

    expect(res.statusCode).toBe(200);
    expect(healthResponseSchema.parse(res.json()).db).toBe('ok');
  });
});

describe('database', () => {
  it('membuat app.db mode WAL dan menjalankan semua migrasi', async () => {
    const dataDir = join(tmp, 'data');
    const app = await testApp({ dataDir });
    await app.close();

    const sqlite = new Database(join(dataDir, 'app.db'));
    expect(sqlite.pragma('journal_mode', { simple: true })).toBe('wal');
    const tables = sqlite
      .prepare("select name from sqlite_master where type = 'table' and name in ('settings', 'users', 'sessions')")
      .all();
    sqlite.close();
    expect(tables).toHaveLength(3);
  });
});

describe('penyajian web', () => {
  it('mengembalikan index.html untuk rute SPA dan 404 JSON untuk /api', async () => {
    const webDir = join(tmp, 'web');
    mkdirSync(webDir, { recursive: true });
    writeFileSync(join(webDir, 'index.html'), '<div id="root"></div>');
    const app = await testApp({ webDir });

    const page = await app.inject({ method: 'GET', url: '/wizard' });
    const missing = await app.inject({ method: 'GET', url: '/api/tidak-ada' });
    await app.close();

    expect(page.statusCode).toBe(200);
    expect(page.body).toContain('id="root"');
    expect(missing.statusCode).toBe(404);
  });

  it('aset yang tidak ada dijawab 404, bukan index.html', async () => {
    const webDir = join(tmp, 'web2');
    mkdirSync(join(webDir, 'assets'), { recursive: true });
    writeFileSync(join(webDir, 'index.html'), '<div id="root"></div>');
    const app = await testApp({ webDir });
    // File yang dibuat setelah server jalan tetap tersaji.
    writeFileSync(join(webDir, 'assets', 'index-baru.js'), 'console.log(1)');

    const fresh = await app.inject({ method: 'GET', url: '/assets/index-baru.js' });
    const stale = await app.inject({ method: 'GET', url: '/assets/index-lama.js' });
    const deepPage = await app.inject({ method: 'GET', url: '/produk/3' });
    await app.close();

    expect(fresh.statusCode).toBe(200);
    expect(fresh.headers['cache-control']).toContain('immutable');
    expect(stale.statusCode).toBe(404);
    expect(deepPage.statusCode).toBe(200);
    expect(deepPage.headers['cache-control']).toBe('no-cache');
  });
});
