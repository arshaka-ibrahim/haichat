import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { conversationSummarySchema, inboxMessageSchema, type RealtimeEvent } from '@haichat/shared';
import type { FastifyInstance } from 'fastify';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { buildApp } from '../src/app.js';
import { contactHandle } from '../src/conversations/inbox-queries.js';
import { startFakeLlm } from './fake-llm.js';
import { owner, sessionCookie, TEST_SETUP_CODE, until } from './helpers.js';

const tmp = mkdtempSync(join(tmpdir(), 'haichat-inbox-'));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

describe('tampilan nomor kontak', () => {
  it.each([
    ['6281200000001@s.whatsapp.net', '+6281200000001'],
    ['1234@lid', 'ID WhatsApp tersembunyi'],
    ['pelanggan-demo-1', 'pelanggan-demo-1'],
  ])('%s → %s', (chatId, expected) => {
    expect(contactHandle(chatId)).toBe(expected);
  });
});

describe('inbox (mode simulasi)', () => {
  let app: FastifyInstance;
  let headers: { cookie: string };
  let fake: Awaited<ReturnType<typeof startFakeLlm>>;

  beforeEach(async () => {
    fake = await startFakeLlm();
    app = await buildApp(
      { dataDir: join(tmp, `app-${Date.now()}-${Math.random()}`), webDir: null, simulator: true },
      { setupCode: TEST_SETUP_CODE, onSetupCode: () => {}, debounceMs: 10, sleep: async () => {} },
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
    await app.inject({ method: 'POST', url: '/api/demo/products', headers });
  });
  afterEach(async () => {
    await app.close();
    await fake.close();
  });

  const customer = (text: string, chatId = 'pelanggan-demo-1') =>
    app.inject({
      method: 'POST',
      url: '/api/simulator/inbound',
      headers,
      payload: { chatId, name: 'Pelanggan Demo', text },
    });

  async function list(tab = 'semua') {
    const res = await app.inject({ method: 'GET', url: `/api/conversations?tab=${tab}`, headers });
    return z.array(conversationSummarySchema).parse(res.json());
  }

  async function messagesOf(id: number) {
    const res = await app.inject({ method: 'GET', url: `/api/conversations/${id}/messages`, headers });
    return z.array(inboxMessageSchema).parse(res.json());
  }

  it('pesan simulasi dijawab AI dan tampil di inbox lengkap dengan jejak', async () => {
    await customer('Topi bucket harga berapa?');
    const [conv] = await until(list, (l) => l[0]?.lastMessageSender === 'ai');
    expect(conv).toMatchObject({ contactName: 'Pelanggan Demo', mode: 'AI', pendingCount: 0, unreadCount: 1 });
    expect(conv?.lastMessagePreview).toBe('Topi Bucket Mini harganya Rp35.000 Kak.');

    const msgs = await messagesOf(conv?.id as number);
    expect(msgs.map((m) => m.sender)).toEqual(['customer', 'ai']);
    expect(msgs[1]?.trace?.trace[0]?.tool).toBe('cari_produk');

    await app.inject({ method: 'POST', url: `/api/conversations/${conv?.id}/read`, headers });
    expect((await list())[0]?.unreadCount).toBe(0);
  });

  it('ambil alih, balas sebagai staf, lalu kembalikan ke AI', async () => {
    await customer('halo kak');
    const id = (await until(list, (l) => l[0]?.lastMessageSender === 'ai'))[0]?.id as number;

    await app.inject({ method: 'POST', url: `/api/conversations/${id}/takeover`, headers });
    expect((await list('saya')).map((c) => c.id)).toEqual([id]);

    // Pelanggan menulis saat staf memegang chat: AI diam, pesan menunggu.
    await customer('kak masih ada?');
    await until(
      () => list('saya'),
      (l) => l[0]?.pendingCount === 1,
    );

    const reply = await app.inject({
      method: 'POST',
      url: `/api/conversations/${id}/reply`,
      headers,
      payload: { text: 'Ada kak, saya bantu' },
    });
    expect(inboxMessageSchema.parse(reply.json())).toMatchObject({ sender: 'staff', status: 'sent' });
    expect((await list('saya'))[0]?.pendingCount).toBe(0);

    await app.inject({
      method: 'POST',
      url: `/api/conversations/${id}/return`,
      headers,
      payload: { ignorePending: false },
    });
    expect((await list('ai')).map((c) => c.id)).toEqual([id]);
  });

  it('chat yang diserahkan AI masuk tab Menunggu', async () => {
    await customer('saya mau refund');
    const waiting = await until(
      () => list('menunggu'),
      (l) => l.length > 0,
    );
    expect(waiting).toHaveLength(1);
    expect(waiting[0]?.handoffReason).toContain('refund');
  });

  it('WebSocket mengirim pesan, perubahan percakapan, dan aktivitas AI secara realtime', async () => {
    const ws = await app.injectWS('/api/ws', { headers });
    const received: RealtimeEvent[] = [];
    ws.on('message', (data) => received.push(JSON.parse(data.toString())));

    await customer('Topi bucket harga berapa?');
    await until(
      () => received,
      (r) => r.some((e) => e.type === 'activity' && e.activity.stage === 'selesai'),
    );
    ws.terminate();

    const types = new Set(received.map((e) => e.type));
    expect(types).toEqual(new Set(['message', 'conversation', 'activity']));
    const stages = received.flatMap((e) => (e.type === 'activity' ? [e.activity.stage] : []));
    expect(stages).toEqual(['membaca', 'menulis', 'mengirim', 'selesai']);
  });

  it('WebSocket mengirim alert saat chat diserahkan ke staf, lengkap dengan ringkasan chat', async () => {
    const ws = await app.injectWS('/api/ws', { headers });
    const received: RealtimeEvent[] = [];
    ws.on('message', (data) => received.push(JSON.parse(data.toString())));
    await customer('saya mau refund');
    const alerts = await until(
      () => received.filter((e) => e.type === 'alert'),
      (a) => a.length > 0,
    );
    ws.terminate();
    expect(alerts[0]).toMatchObject({
      kind: 'handoff',
      conversation: { contactName: 'Pelanggan Demo', mode: 'MENUNGGU_STAF' },
    });
  });

  it('pengaturan notifikasi: bawaan, simpan, dan validasi', async () => {
    const get = await app.inject({ method: 'GET', url: '/api/notifications/settings', headers });
    expect(get.json()).toEqual({ waitingReminderMinutes: 10, waitingMessage: '' });
    const put = await app.inject({
      method: 'PUT',
      url: '/api/notifications/settings',
      headers,
      payload: { waitingReminderMinutes: 15, waitingMessage: '  Admin segera membalas ya.  ' },
    });
    expect(put.json()).toEqual({ waitingReminderMinutes: 15, waitingMessage: 'Admin segera membalas ya.' });
    const bad = await app.inject({
      method: 'PUT',
      url: '/api/notifications/settings',
      headers,
      payload: { waitingReminderMinutes: 999, waitingMessage: '' },
    });
    expect(bad.statusCode).toBe(400);
    expect((await app.inject({ method: 'GET', url: '/api/notifications/settings' })).statusCode).toBe(401);
  });

  it('gambar dari pelanggan disimpan dan bisa dibuka staf lewat alamat khusus', async () => {
    // PNG 1x1 piksel.
    const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    const res = await app.inject({
      method: 'POST',
      url: '/api/simulator/inbound',
      headers,
      payload: {
        chatId: 'pelanggan-gambar',
        name: 'Pelanggan Gambar',
        text: 'yang ini ada?',
        image: `data:image/png;base64,${png}`,
      },
    });
    expect(res.statusCode, res.body).toBe(200);
    const conv = (await until(list, (l) => l.some((c) => c.contactHandle === 'pelanggan-gambar'))).find(
      (c) => c.contactHandle === 'pelanggan-gambar',
    );
    const [first] = await messagesOf(conv?.id as number);
    expect(first).toMatchObject({ type: 'image', text: 'yang ini ada?' });
    expect(first?.mediaUrl).toMatch(/^\/api\/media\/[a-f0-9]{32}\.png$/);

    const img = await app.inject({ method: 'GET', url: first?.mediaUrl as string, headers });
    expect(img.statusCode).toBe(200);
    expect(img.headers['content-type']).toBe('image/png');
    expect(img.headers['cache-control']).toBe('private, max-age=86400');
    expect(img.rawPayload.equals(Buffer.from(png, 'base64'))).toBe(true);

    expect((await app.inject({ method: 'GET', url: first?.mediaUrl as string })).statusCode).toBe(401);
    expect((await app.inject({ method: 'GET', url: '/api/media/..%2Fapp.db', headers })).statusCode).toBe(404);

    const bad = await app.inject({
      method: 'POST',
      url: '/api/simulator/inbound',
      headers,
      payload: { chatId: 'pelanggan-gambar', image: 'data:text/html;base64,PGgxPg==' },
    });
    expect(bad.statusCode).toBe(400);
  });

  it('staf mengirim gambar lewat API dan gambarnya bisa dibuka lagi', async () => {
    await customer('kak ada foto aslinya?');
    const id = (await until(list, (l) => l[0]?.lastMessageSender === 'ai'))[0]?.id as number;
    const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    const res = await app.inject({
      method: 'POST',
      url: `/api/conversations/${id}/reply-image`,
      headers,
      payload: { image: `data:image/png;base64,${png}`, caption: 'Ini foto aslinya' },
    });
    expect(res.statusCode, res.body).toBe(200);
    const sent = inboxMessageSchema.parse(res.json());
    expect(sent).toMatchObject({ sender: 'staff', type: 'image', text: 'Ini foto aslinya', status: 'sent' });
    const img = await app.inject({ method: 'GET', url: sent.mediaUrl as string, headers });
    expect(img.rawPayload.equals(Buffer.from(png, 'base64'))).toBe(true);
    expect((await list('saya')).map((c) => c.id)).toEqual([id]);

    const bad = await app.inject({
      method: 'POST',
      url: `/api/conversations/${id}/reply-image`,
      headers,
      payload: { image: 'data:image/gif;base64,R0lGOA==' },
    });
    expect(bad.statusCode).toBe(400);
  });

  it('WebSocket menolak koneksi tanpa login', async () => {
    const ws = await app.injectWS('/api/ws');
    const code = await new Promise<number>((r) => ws.on('close', (c) => r(c)));
    expect(code).toBe(4401);
  });

  it('mode simulasi tidak tersedia bila server dijalankan biasa', async () => {
    const normal = await buildApp(
      { dataDir: join(tmp, `normal-${Date.now()}`), webDir: null },
      { setupCode: TEST_SETUP_CODE, onSetupCode: () => {} },
    );
    const res = await normal.inject({
      method: 'POST',
      url: '/api/setup/owner',
      payload: { ...owner, setupCode: TEST_SETUP_CODE },
    });
    const sim = await normal.inject({
      method: 'POST',
      url: '/api/simulator/inbound',
      headers: { cookie: sessionCookie(res) },
      payload: { chatId: 'x-123', text: 'halo' },
    });
    await normal.close();
    expect(sim.statusCode).toBe(404);
  });
});
