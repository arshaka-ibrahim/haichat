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
});
