import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setupStatusSchema } from '@haichat/shared';
import type { FastifyInstance } from 'fastify';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { owner, sessionCookie, TEST_SETUP_CODE, testApp } from './helpers.js';

let app: FastifyInstance;
beforeEach(async () => {
  app = await testApp();
});
afterEach(() => app.close());

const business = { name: 'Toko Sinar Contoh', type: 'pakaian anak', timezone: 'Asia/Jakarta' };

async function createOwner(setupCode = TEST_SETUP_CODE) {
  return app.inject({ method: 'POST', url: '/api/setup/owner', payload: { ...owner, setupCode } });
}

async function status() {
  return setupStatusSchema.parse((await app.inject({ method: 'GET', url: '/api/setup/status' })).json());
}

describe('pengaturan awal', () => {
  it('instalasi baru belum punya pemilik', async () => {
    expect(await status()).toEqual({
      hasOwner: false,
      business: null,
      whatsappRiskAcknowledged: false,
      completed: false,
    });
  });

  it('menolak pembuatan pemilik dengan kode setup salah', async () => {
    const res = await createOwner('ZZZZ-ZZZZ');
    expect(res.statusCode).toBe(403);
    expect((await status()).hasOwner).toBe(false);
  });

  it('menolak kata sandi yang terlalu pendek', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/setup/owner',
      payload: { ...owner, password: 'pendek', setupCode: TEST_SETUP_CODE },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toContain('Minimal 12');
  });

  it('membuat pemilik, langsung masuk, dan tidak bisa membuat pemilik kedua', async () => {
    const res = await createOwner();
    expect(res.statusCode).toBe(200);
    expect(res.json().user).toMatchObject({ email: owner.email, role: 'owner' });

    const me = await app.inject({ method: 'GET', url: '/api/auth/me', headers: { cookie: sessionCookie(res) } });
    expect(me.json().user.email).toBe(owner.email);

    const second = await createOwner();
    expect(second.statusCode).toBe(409);
  });

  it('menyelesaikan wizard: info bisnis, risiko WhatsApp, selesai', async () => {
    const cookie = sessionCookie(await createOwner());
    const headers = { cookie };

    const early = await app.inject({ method: 'POST', url: '/api/setup/complete', headers });
    expect(early.statusCode).toBe(409);

    const biz = await app.inject({ method: 'PUT', url: '/api/setup/business', headers, payload: business });
    expect(biz.statusCode).toBe(200);
    const risk = await app.inject({
      method: 'PUT',
      url: '/api/setup/whatsapp-risk',
      headers,
      payload: { acknowledged: true },
    });
    expect(risk.statusCode).toBe(200);
    const done = await app.inject({ method: 'POST', url: '/api/setup/complete', headers });
    expect(done.statusCode).toBe(200);

    expect(await status()).toEqual({ hasOwner: true, business, whatsappRiskAcknowledged: true, completed: true });
  });

  it('menolak perubahan info bisnis tanpa login', async () => {
    await createOwner();
    const res = await app.inject({ method: 'PUT', url: '/api/setup/business', payload: business });
    expect(res.statusCode).toBe(401);
  });

  it('menolak zona waktu yang tidak dikenal', async () => {
    const cookie = sessionCookie(await createOwner());
    const res = await app.inject({
      method: 'PUT',
      url: '/api/setup/business',
      headers: { cookie },
      payload: { ...business, timezone: 'Mars/Olympus' },
    });
    expect(res.statusCode).toBe(400);
  });
});

describe('login', () => {
  it('masuk dengan kata sandi benar, ditolak bila salah, dan keluar menghapus sesi', async () => {
    await createOwner();

    const wrong = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: owner.email, password: 'salah-salah-salah' },
    });
    expect(wrong.statusCode).toBe(401);

    const unknown = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'tidak-ada@contoh.test', password: owner.password },
    });
    expect(unknown.statusCode).toBe(401);
    expect(unknown.json().error).toBe(wrong.json().error);

    const ok = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: owner.email.toUpperCase(), password: owner.password },
    });
    expect(ok.statusCode).toBe(200);
    const cookie = sessionCookie(ok);

    await app.inject({ method: 'POST', url: '/api/auth/logout', headers: { cookie } });
    const me = await app.inject({ method: 'GET', url: '/api/auth/me', headers: { cookie } });
    expect(me.json().user).toBeNull();
  });

  it('membatasi percobaan login berulang', async () => {
    const codes: number[] = [];
    for (let i = 0; i < 11; i++) {
      const res = await app.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { email: owner.email, password: 'salah-salah-salah' },
      });
      codes.push(res.statusCode);
    }
    expect(codes.at(-1)).toBe(429);
  });

  it('tidak bisa dilewati dengan memalsukan X-Forwarded-For bila TRUST_PROXY mati', async () => {
    let last = 0;
    for (let i = 0; i < 11; i++) {
      const res = await app.inject({
        method: 'POST',
        url: '/api/auth/login',
        headers: { 'x-forwarded-for': `203.0.113.${i}` },
        payload: { email: owner.email, password: 'salah-salah-salah' },
      });
      last = res.statusCode;
    }
    expect(last).toBe(429);
  });
});

describe('kode setup', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'haichat-setup-'));
  afterAll(() => rmSync(tmp, { recursive: true, force: true }));

  it('dicetak saat belum ada pemilik dan tidak lagi setelah pemilik dibuat', async () => {
    const dataDir = join(tmp, 'data');
    const printed: string[] = [];
    const first = await buildApp({ dataDir, webDir: null }, { onSetupCode: (c) => printed.push(c) });
    expect(printed[0]).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    const res = await first.inject({
      method: 'POST',
      url: '/api/setup/owner',
      payload: { ...owner, setupCode: printed[0] },
    });
    expect(res.statusCode).toBe(200);
    await first.close();

    const second = await buildApp({ dataDir, webDir: null }, { onSetupCode: (c) => printed.push(c) });
    await second.close();
    expect(printed).toHaveLength(1);
  });
});
