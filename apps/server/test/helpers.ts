import type { LightMyRequestResponse } from 'fastify';
import { buildApp } from '../src/app.js';

export const TEST_SETUP_CODE = 'ABCD-EFGH';

export const owner = { name: 'Pemilik Uji', email: 'pemilik@contoh.test', password: 'kata-sandi-uji-panjang' };

export function testApp(opts: { dataDir?: string; webDir?: string | null } = {}) {
  return buildApp(
    { dataDir: opts.dataDir ?? ':memory:', webDir: opts.webDir ?? null },
    { setupCode: TEST_SETUP_CODE, onSetupCode: () => {} },
  );
}

/** Ambil nilai cookie sesi dari respons, untuk dikirim di permintaan berikutnya. */
export function sessionCookie(res: LightMyRequestResponse): string {
  const cookie = res.cookies.find((c) => c.name === 'haichat_session');
  if (!cookie) throw new Error('Cookie sesi tidak ada di respons');
  return `haichat_session=${cookie.value}`;
}

/** Tunggu sampai kondisi terpenuhi (untuk proses latar seperti balasan AI), bukan jeda tetap yang rapuh saat mesin sibuk. */
export async function until<T>(fn: () => Promise<T> | T, ok: (v: T) => boolean, timeoutMs = 5_000): Promise<T> {
  const start = Date.now();
  for (;;) {
    const v = await fn();
    if (ok(v)) return v;
    if (Date.now() - start > timeoutMs) throw new Error('Kondisi tidak terpenuhi dalam batas waktu');
    await new Promise((r) => setTimeout(r, 20));
  }
}
