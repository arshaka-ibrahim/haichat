import { createHmac } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { whatsappSettingsSchema } from '@haichat/shared';
import type { FastifyInstance } from 'fastify';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { CloudChannel } from '../src/channel/cloud.js';
import { describeGraphError, parseCloudWebhook, validSignature } from '../src/channel/cloud-map.js';
import type { InboundMessage } from '../src/channel/types.js';
import { startFakeLlm } from './fake-llm.js';
import { owner, sessionCookie, TEST_SETUP_CODE, until } from './helpers.js';

const tmp = mkdtempSync(join(tmpdir(), 'haichat-cloud-'));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

const PHONE_ID = '123456789012345';
const APP_SECRET = 'rahasia-aplikasi-uji';

function webhook(messages: object[], contacts = [{ wa_id: '6281100000001', profile: { name: 'Rina' } }]) {
  return {
    object: 'whatsapp_business_account',
    entry: [{ changes: [{ field: 'messages', value: { contacts, messages } }] }],
  };
}

/** Graph API tiruan: mencatat permintaan dan menjawab sesuai jalur. */
function fakeGraph() {
  const calls: { url: string; method: string; body: unknown }[] = [];
  const fetchFn = (async (url: string | URL, init?: RequestInit) => {
    const u = String(url);
    const body = init?.body instanceof FormData ? 'form' : init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ url: u, method: init?.method ?? 'GET', body });
    if (u.includes('fields=display_phone_number')) return Response.json({ display_phone_number: '+62 811-0000-0009' });
    if (u.endsWith('/media')) return Response.json({ id: 'media-keluar-1' });
    if (u.startsWith('https://lookaside.test/')) return new Response(new Uint8Array([0xff, 0xd8, 0xff, 9]));
    if (u.endsWith('/media-masuk-1')) return Response.json({ url: 'https://lookaside.test/media-masuk-1' });
    if (u.endsWith('/messages')) return Response.json({ messages: [{ id: 'wamid.keluar' }] });
    return Response.json({ error: { message: 'tidak dikenal' } }, { status: 404 });
  }) as typeof fetch;
  return { calls, fetchFn };
}

describe('webhook Cloud API', () => {
  it('membaca teks, gambar, dan tombol; mengabaikan status dan payload lain', () => {
    const parsed = parseCloudWebhook(
      webhook([
        { id: 'w1', from: '6281100000001', timestamp: '1764300000', type: 'text', text: { body: 'halo' } },
        { id: 'w2', from: '6281100000001', type: 'image', image: { id: 'm1', mime_type: 'image/png', caption: 'ini' } },
        { id: 'w3', from: '6281100000001', type: 'interactive', interactive: { button_reply: { title: 'Ya' } } },
        { id: 'w4', from: '6281100000001', type: 'sticker' },
      ]),
    );
    expect(parsed.map((m) => [m.type, m.text, m.chatId, m.pushName])).toEqual([
      ['text', 'halo', '6281100000001@s.whatsapp.net', 'Rina'],
      ['image', 'ini', '6281100000001@s.whatsapp.net', 'Rina'],
      ['text', 'Ya', '6281100000001@s.whatsapp.net', 'Rina'],
      ['other', '', '6281100000001@s.whatsapp.net', 'Rina'],
    ]);
    expect(parsed[1]).toMatchObject({ mediaId: 'm1', mimeType: 'image/png' });
    expect(parseCloudWebhook({ object: 'page', entry: [] })).toEqual([]);
    expect(
      parseCloudWebhook({
        object: 'whatsapp_business_account',
        entry: [{ changes: [{ field: 'messages', value: { statuses: [{}] } }] }],
      }),
    ).toEqual([]);
  });

  it('tanda tangan diperiksa dengan App Secret', () => {
    const raw = Buffer.from('{"a":1}');
    const sig = `sha256=${createHmac('sha256', APP_SECRET).update(raw).digest('hex')}`;
    expect(validSignature(raw, sig, APP_SECRET)).toBe(true);
    expect(validSignature(raw, sig, 'rahasia-lain')).toBe(false);
    expect(validSignature(Buffer.from('{"a":2}'), sig, APP_SECRET)).toBe(false);
    expect(validSignature(raw, undefined, APP_SECRET)).toBe(false);
  });

  it('galat Meta dijelaskan dengan bahasa awam, termasuk batas 24 jam', () => {
    expect(describeGraphError(400, { error: { code: 131047 } })).toMatch(/24 jam/);
    expect(describeGraphError(401, { error: { code: 190 } })).toMatch(/token/i);
  });
});

describe('adapter Cloud API', () => {
  const config = () => ({ phoneNumberId: PHONE_ID, apiVersion: 'v26.0', accessToken: 'token-uji' });

  it('tersambung lewat pemeriksaan nomor; kirim teks, gambar, dan tanda baca ke Graph API', async () => {
    const g = fakeGraph();
    const ch = new CloudChannel({ config, onMessage: () => {}, fetch: g.fetchFn });
    await ch.start();
    expect(ch.status()).toEqual({ state: 'connected', phone: '6281100000009' });

    await ch.sendText('6281100000001@s.whatsapp.net', 'Halo Kak');
    await ch.sendImage('6281100000001@s.whatsapp.net', {
      bytes: new Uint8Array([1, 2]),
      mimeType: 'image/jpeg',
      caption: '',
    });
    await ch.markRead('6281100000001@s.whatsapp.net', ['wamid.masuk']);
    const posts = g.calls.filter((c) => c.method === 'POST');
    expect(posts.map((c) => c.url.replace('https://graph.facebook.com/v26.0', ''))).toEqual([
      `/${PHONE_ID}/messages`,
      `/${PHONE_ID}/media`,
      `/${PHONE_ID}/messages`,
      `/${PHONE_ID}/messages`,
    ]);
    expect(posts[0]?.body).toMatchObject({ to: '6281100000001', type: 'text', text: { body: 'Halo Kak' } });
    expect(posts[2]?.body).toMatchObject({ type: 'image', image: { id: 'media-keluar-1' } });
    expect(posts[3]?.body).toEqual({ messaging_product: 'whatsapp', status: 'read', message_id: 'wamid.masuk' });
  });

  it('gambar masuk diunduh lewat Graph API saat diproses', async () => {
    const g = fakeGraph();
    const got: InboundMessage[] = [];
    const ch = new CloudChannel({ config, onMessage: (m) => void got.push(m), fetch: g.fetchFn });
    await ch.receive(webhook([{ id: 'w9', from: '6281100000001', type: 'image', image: { id: 'media-masuk-1' } }]));
    expect(got[0]).toMatchObject({ type: 'image', fromMe: false, messageId: 'w9' });
    expect([...((await got[0]?.media?.download()) ?? [])]).toEqual([0xff, 0xd8, 0xff, 9]);
    expect(ch.lastInboundAt()).not.toBeNull();
  });

  it('tanpa pengaturan: tidak punya sesi dan menolak tersambung', async () => {
    const ch = new CloudChannel({ config: () => null, onMessage: () => {} });
    expect(ch.hasSession()).toBe(false);
    await expect(ch.start()).rejects.toThrow(/belum diatur/);
  });
});

describe('API Cloud API', () => {
  let app: FastifyInstance;
  let headers: { cookie: string };
  let fake: Awaited<ReturnType<typeof startFakeLlm>>;
  let g: ReturnType<typeof fakeGraph>;
  const dataDir = () => join(tmp, `app-${Date.now()}-${Math.random()}`);
  let dir: string;

  beforeEach(async () => {
    fake = await startFakeLlm();
    g = fakeGraph();
    dir = dataDir();
    app = await buildApp(
      { dataDir: dir, webDir: null },
      {
        setupCode: TEST_SETUP_CODE,
        onSetupCode: () => {},
        debounceMs: 10,
        sleep: async () => {},
        cloudFetch: g.fetchFn,
        channelFactory: () => ({
          start: async () => {},
          stop: async () => {},
          logout: async () => {},
          hasSession: () => false,
          lastInboundAt: () => null,
          status: () => ({ state: 'disconnected' as const }),
          sendText: async () => {},
          sendImage: async () => {},
          markRead: async () => {},
          setTyping: async () => {},
        }),
      },
    );
    await app.ready();
    const res = await app.inject({
      method: 'POST',
      url: '/api/setup/owner',
      payload: { ...owner, setupCode: TEST_SETUP_CODE },
    });
    headers = { cookie: sessionCookie(res) };
    await app.inject({
      method: 'PUT',
      url: '/api/llm/primary',
      headers,
      payload: { preset: 'custom', baseUrl: fake.url, apiKey: 'sk-uji-1234', model: 'model-a' },
    });
  });
  afterEach(async () => {
    await app.close();
    await fake.close();
  });

  const save = (payload: object) => app.inject({ method: 'PUT', url: '/api/whatsapp/cloud', headers, payload });
  const post = (body: object, secret = APP_SECRET) => {
    const raw = JSON.stringify(body);
    return app.inject({
      method: 'POST',
      url: '/api/whatsapp/cloud/webhook',
      headers: {
        'content-type': 'application/json',
        'x-hub-signature-256': `sha256=${createHmac('sha256', secret).update(raw).digest('hex')}`,
      },
      payload: raw,
    });
  };

  it('pengaturan disimpan terenkripsi dan rahasia tidak pernah dikirim balik', async () => {
    expect((await save({ phoneNumberId: PHONE_ID, apiVersion: 'v26.0' })).statusCode).toBe(400);
    const res = await save({
      phoneNumberId: PHONE_ID,
      apiVersion: 'v26.0',
      accessToken: 'token-rahasia-1',
      appSecret: APP_SECRET,
    });
    const s = whatsappSettingsSchema.parse(res.json());
    expect(s.cloud).toMatchObject({ phoneNumberId: PHONE_ID, hasAccessToken: true, hasAppSecret: true });
    expect(s.cloud?.verifyToken.length).toBeGreaterThan(10);
    expect(res.body).not.toContain('token-rahasia-1');
    await app.close();
    const db = readFileSync(join(dir, 'app.db')).toString('latin1');
    expect(db).not.toContain('token-rahasia-1');
    expect(db).not.toContain(APP_SECRET);
    app = await buildApp({ dataDir: dir, webDir: null }, { setupCode: TEST_SETUP_CODE, onSetupCode: () => {} });
  });

  it('verifikasi webhook, pesan bertanda tangan diproses dan dibalas lewat Cloud API', async () => {
    const saved = whatsappSettingsSchema.parse(
      (
        await save({ phoneNumberId: PHONE_ID, apiVersion: 'v26.0', accessToken: 'token-uji', appSecret: APP_SECRET })
      ).json(),
    );
    const verify = (token: string) =>
      app.inject({
        method: 'GET',
        url: `/api/whatsapp/cloud/webhook?hub.mode=subscribe&hub.verify_token=${token}&hub.challenge=tantangan-1`,
      });
    expect((await verify('salah')).statusCode).toBe(403);
    const ok = await verify(saved.cloud?.verifyToken as string);
    expect([ok.statusCode, ok.body]).toEqual([200, 'tantangan-1']);

    const msg = webhook([{ id: 'wamid.1', from: '6281100000001', type: 'text', text: { body: 'kak ada kaos?' } }]);
    // Penyedia masih Baileys: pesan diakui tapi tidak diproses.
    expect((await post(msg)).json()).toEqual({ ok: true, received: 0 });

    const sw = await app.inject({
      method: 'PUT',
      url: '/api/whatsapp/provider',
      headers,
      payload: { provider: 'cloud' },
    });
    expect(sw.json()).toMatchObject({ provider: 'cloud' });
    const connect = await app.inject({ method: 'POST', url: '/api/whatsapp/connect', headers });
    expect(connect.json()).toMatchObject({ state: 'connected', phone: '6281100000009', provider: 'cloud' });

    expect((await post(msg, 'rahasia-palsu')).statusCode).toBe(401);
    expect((await post(msg)).json()).toEqual({ ok: true, received: 1 });

    // AI menjawab dan balasannya dikirim ke nomor pelanggan lewat Graph API.
    const sent = await until(
      () => g.calls.filter((c) => c.method === 'POST' && (c.body as { type?: string })?.type === 'text'),
      (v) => v.length > 0,
    );
    expect(sent[0]?.body).toMatchObject({ to: '6281100000001' });
    const read = g.calls.find((c) => (c.body as { status?: string })?.status === 'read');
    expect(read?.body).toMatchObject({ message_id: 'wamid.1' });
  });

  it('ganti ke Cloud API butuh pengaturan; hapus pengaturan kembali ke Baileys', async () => {
    const sw = await app.inject({
      method: 'PUT',
      url: '/api/whatsapp/provider',
      headers,
      payload: { provider: 'cloud' },
    });
    expect(sw.statusCode).toBe(409);
    await save({ phoneNumberId: PHONE_ID, apiVersion: 'v26.0', accessToken: 'token-uji', appSecret: APP_SECRET });
    await app.inject({ method: 'PUT', url: '/api/whatsapp/provider', headers, payload: { provider: 'cloud' } });
    const del = await app.inject({ method: 'DELETE', url: '/api/whatsapp/cloud', headers });
    expect(whatsappSettingsSchema.parse(del.json())).toEqual({ provider: 'baileys', cloud: null });
  });
});
