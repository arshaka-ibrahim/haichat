import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { whatsappStatusSchema } from '@haichat/shared';
import type { FastifyInstance } from 'fastify';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { isPaired, isPrivateChat, mapWaMessage, reconnectDelayMs } from '../src/channel/baileys-map.js';
import type { ChannelController, ChannelStatus, InboundMessage } from '../src/channel/types.js';
import { startFakeLlm } from './fake-llm.js';
import { owner, sessionCookie, TEST_SETUP_CODE, until } from './helpers.js';

describe('pemetaan pesan Baileys', () => {
  const key = { remoteJid: '6281200000001@s.whatsapp.net', id: 'ABC', fromMe: false };

  it('membaca teks biasa dan teks panjang', () => {
    expect(
      mapWaMessage({ key, pushName: 'Budi', messageTimestamp: 1_764_300_000, message: { conversation: 'halo' } }),
    ).toEqual({
      messageId: 'ABC',
      chatId: key.remoteJid,
      pushName: 'Budi',
      type: 'text',
      text: 'halo',
      fromMe: false,
      ts: new Date(1_764_300_000_000),
    });
    expect(mapWaMessage({ key, message: { extendedTextMessage: { text: 'kak https://contoh.test' } } })?.text).toBe(
      'kak https://contoh.test',
    );
  });

  it('gambar dibaca keterangannya, jenis lain ditandai', () => {
    expect(mapWaMessage({ key, message: { imageMessage: { caption: 'yang ini ada?' } } })).toMatchObject({
      type: 'image',
      text: 'yang ini ada?',
    });
    expect(mapWaMessage({ key, message: {} })).toMatchObject({ type: 'other', text: '' });
  });

  it('mengabaikan grup, status, pesan sistem, reaksi, dan pesan tanpa isi', () => {
    expect(mapWaMessage({ key: { ...key, remoteJid: '120363@g.us' }, message: { conversation: 'x' } })).toBeNull();
    expect(mapWaMessage({ key: { ...key, remoteJid: 'status@broadcast' }, message: { conversation: 'x' } })).toBeNull();
    expect(mapWaMessage({ key, message: { protocolMessage: {} } })).toBeNull();
    expect(mapWaMessage({ key, message: { reactionMessage: {} } })).toBeNull();
    expect(mapWaMessage({ key, message: null })).toBeNull();
  });

  it('chat pribadi termasuk alamat LID baru WhatsApp', () => {
    expect(isPrivateChat('123456789@lid')).toBe(true);
    expect(isPrivateChat('123@newsletter')).toBe(false);
  });

  it('jeda sambung ulang bertahap dan berhenti di 60 detik', () => {
    expect([0, 1, 2, 5, 50].map(reconnectDelayMs)).toEqual([1_000, 2_000, 5_000, 60_000, 60_000]);
  });
});

/** Kanal tiruan: pesan pelanggan "masuk" lewat emit(), pesan keluar dicatat. */
class FakeChannel implements ChannelController {
  sent: { chatId: string; text: string }[] = [];
  current: ChannelStatus = { state: 'disconnected' };
  started = 0;
  constructor(private readonly handlers: { onMessage: (m: InboundMessage) => Promise<void> }) {}
  emit(m: InboundMessage) {
    return this.handlers.onMessage(m);
  }
  status() {
    return this.current;
  }
  hasSession() {
    return false;
  }
  lastInboundAt() {
    return null;
  }
  async start() {
    this.started++;
    this.current = { state: 'qr', qr: 'kode-qr-uji' };
  }
  async stop() {
    this.current = { state: 'disconnected' };
  }
  async logout() {
    this.current = { state: 'disconnected' };
  }
  async sendText(chatId: string, text: string) {
    this.sent.push({ chatId, text });
  }
  async sendImage(chatId: string, image: { caption: string }) {
    this.sent.push({ chatId, text: `[gambar] ${image.caption}` });
  }
  async markRead() {}
  async setTyping() {}
}

const tmp = mkdtempSync(join(tmpdir(), 'haichat-wa-'));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

describe('WhatsApp di server', () => {
  let app: FastifyInstance;
  let channel: FakeChannel;
  let headers: { cookie: string };
  let fake: Awaited<ReturnType<typeof startFakeLlm>>;

  beforeEach(async () => {
    const dataDir = join(tmp, `app-${Date.now()}-${Math.random()}`);
    fake = await startFakeLlm();
    app = await buildApp(
      { dataDir, webDir: null },
      {
        setupCode: TEST_SETUP_CODE,
        onSetupCode: () => {},
        channelFactory: (h) => {
          channel = new FakeChannel(h);
          return channel;
        },
        debounceMs: 10,
        sleep: async () => {},
      },
    );
    await app.ready();
    const res = await app.inject({
      method: 'POST',
      url: '/api/setup/owner',
      payload: { ...owner, setupCode: TEST_SETUP_CODE },
    });
    headers = { cookie: sessionCookie(res) };
  });
  afterEach(async () => {
    await app.close();
    await fake.close();
  });

  async function prepare({ risk = true, llm = true } = {}) {
    if (risk) {
      await app.inject({ method: 'PUT', url: '/api/setup/whatsapp-risk', headers, payload: { acknowledged: true } });
    }
    if (llm) {
      await app.inject({
        method: 'PUT',
        url: '/api/llm/primary',
        headers,
        payload: { preset: 'custom', baseUrl: fake.url, apiKey: 'sk-uji-1234', model: 'model-a' },
      });
    }
  }

  it('menautkan butuh persetujuan risiko dan model AI', async () => {
    await prepare({ risk: false, llm: false });
    let res = await app.inject({ method: 'POST', url: '/api/whatsapp/connect', headers });
    expect(res.json().error).toContain('risiko');

    await prepare({ risk: true, llm: false });
    res = await app.inject({ method: 'POST', url: '/api/whatsapp/connect', headers });
    expect(res.json().error).toContain('Model AI');
    expect(channel.started).toBe(0);
  });

  it('menampilkan QR sebagai gambar setelah dinyalakan', async () => {
    await prepare();
    const res = await app.inject({ method: 'POST', url: '/api/whatsapp/connect', headers });
    const status = whatsappStatusSchema.parse(res.json());
    expect(status.state).toBe('qr');
    expect(status.qrDataUrl).toMatch(/^data:image\/png;base64,/);
  });

  it('hanya pemilik yang bisa melihat dan mengatur WhatsApp', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/whatsapp' });
    expect(res.statusCode).toBe(401);
  });

  it('pesan pelanggan dari WhatsApp dijawab AI dengan harga dari data produk', async () => {
    await prepare();
    await app.inject({ method: 'POST', url: '/api/demo/products', headers });
    await channel.emit({
      messageId: 'WA1',
      chatId: '6281200000001@s.whatsapp.net',
      pushName: 'Pelanggan Uji',
      type: 'text',
      text: 'Celana Jogger harga berapa?',
      fromMe: false,
      ts: new Date(),
    });
    await until(
      () => channel.sent,
      (s) => s.length > 0,
    );
    expect(channel.sent).toEqual([
      { chatId: '6281200000001@s.whatsapp.net', text: 'Celana Jogger Santai harganya Rp75.000 Kak.' },
    ]);
  });
});

describe('sesi WhatsApp tersimpan', () => {
  it('penautan lewat QR dihitung tertaut walau registered false', () => {
    expect(isPaired({ registered: false, me: { id: '6281100000000:5@s.whatsapp.net' } })).toBe(true);
    expect(isPaired({ registered: true })).toBe(true);
  });

  it('QR yang tampil tapi belum di-scan bukan sesi tertaut', () => {
    expect(isPaired({ registered: false })).toBe(false);
    expect(isPaired({ registered: false, me: null })).toBe(false);
  });
});
