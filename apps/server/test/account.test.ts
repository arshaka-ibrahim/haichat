import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { owner, sessionCookie, TEST_SETUP_CODE, testApp } from './helpers.js';

let app: FastifyInstance;
let headers: { cookie: string };

beforeEach(async () => {
  app = await testApp();
  const res = await app.inject({
    method: 'POST',
    url: '/api/setup/owner',
    payload: { ...owner, setupCode: TEST_SETUP_CODE },
  });
  headers = { cookie: sessionCookie(res) };
});
afterEach(() => app.close());

const login = (password: string) =>
  app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: owner.email, password } });
const me = (cookie: { cookie: string }) => app.inject({ method: 'GET', url: '/api/auth/me', headers: cookie });

describe('ganti kata sandi', () => {
  it('kata sandi lama wajib benar; berhasil: perangkat lain keluar, perangkat ini tetap masuk', async () => {
    const other = { cookie: sessionCookie(await login(owner.password)) };

    const wrong = await app.inject({
      method: 'POST',
      url: '/api/auth/password',
      headers,
      payload: { currentPassword: 'salah-sekali', newPassword: 'kata-sandi-baru-panjang' },
    });
    expect(wrong.statusCode).toBe(400);

    const ok = await app.inject({
      method: 'POST',
      url: '/api/auth/password',
      headers,
      payload: { currentPassword: owner.password, newPassword: 'kata-sandi-baru-panjang' },
    });
    expect(ok.statusCode, ok.body).toBe(200);

    expect((await me(headers)).json().user?.email).toBe(owner.email);
    expect((await me(other)).json().user).toBeNull();
    expect((await login(owner.password)).statusCode).toBe(401);
    expect((await login('kata-sandi-baru-panjang')).statusCode).toBe(200);
  });

  it('wajib login dan kata sandi baru minimal panjangnya', async () => {
    const anon = await app.inject({
      method: 'POST',
      url: '/api/auth/password',
      payload: { currentPassword: owner.password, newPassword: 'kata-sandi-baru-panjang' },
    });
    expect(anon.statusCode).toBe(401);
    const short = await app.inject({
      method: 'POST',
      url: '/api/auth/password',
      headers,
      payload: { currentPassword: owner.password, newPassword: 'pendek' },
    });
    expect(short.statusCode).toBe(400);
  });
});

describe('profil usaha setelah wizard', () => {
  it('pemilik bisa mengubah nama, jenis, dan zona waktu', async () => {
    const res = await app.inject({
      method: 'PUT',
      url: '/api/setup/business',
      headers,
      payload: { name: 'Toko Contoh Baru', type: 'kue', timezone: 'Asia/Makassar' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().business).toEqual({ name: 'Toko Contoh Baru', type: 'kue', timezone: 'Asia/Makassar' });
  });
});
