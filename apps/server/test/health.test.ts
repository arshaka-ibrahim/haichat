import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { healthResponseSchema } from '@haichat/shared';
import Database from 'better-sqlite3';
import { afterAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';

const tmp = mkdtempSync(join(tmpdir(), 'haichat-test-'));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

describe('GET /api/health', () => {
  it('membalas status ok sesuai skema bersama', async () => {
    const app = await buildApp({ dataDir: ':memory:', webDir: null });
    const res = await app.inject({ method: 'GET', url: '/api/health' });
    await app.close();

    expect(res.statusCode).toBe(200);
    expect(healthResponseSchema.parse(res.json()).db).toBe('ok');
  });
});

describe('database', () => {
  it('membuat app.db mode WAL dan menjalankan migrasi', async () => {
    const dataDir = join(tmp, 'data');
    const app = await buildApp({ dataDir, webDir: null });
    await app.close();

    const sqlite = new Database(join(dataDir, 'app.db'));
    expect(sqlite.pragma('journal_mode', { simple: true })).toBe('wal');
    const table = sqlite.prepare("select name from sqlite_master where type = 'table' and name = 'settings'").get();
    sqlite.close();
    expect(table).toBeDefined();
  });
});

describe('penyajian web', () => {
  it('mengembalikan index.html untuk rute SPA dan 404 JSON untuk /api', async () => {
    const webDir = join(tmp, 'web');
    mkdirSync(webDir, { recursive: true });
    writeFileSync(join(webDir, 'index.html'), '<div id="root"></div>');
    const app = await buildApp({ dataDir: ':memory:', webDir });

    const page = await app.inject({ method: 'GET', url: '/wizard' });
    const missing = await app.inject({ method: 'GET', url: '/api/tidak-ada' });
    await app.close();

    expect(page.statusCode).toBe(200);
    expect(page.body).toContain('id="root"');
    expect(missing.statusCode).toBe(404);
  });
});
