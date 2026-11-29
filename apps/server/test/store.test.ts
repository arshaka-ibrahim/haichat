import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { conversationSummarySchema, defaultWorkingHours, storeInfoSchema, weekdays } from '@haichat/shared';
import type { FastifyInstance } from 'fastify';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { buildApp } from '../src/app.js';
import { openDb } from '../src/db/client.js';
import { searchFaqs } from '../src/domain/faq-search.js';
import { createCatalogExecutor } from '../src/engine/catalog-tools.js';
import { setSetting } from '../src/settings.js';
import { createFaq } from '../src/store/repo.js';
import { startFakeLlm } from './fake-llm.js';
import { owner, sessionCookie, TEST_SETUP_CODE, until } from './helpers.js';

const faqList = [
  { id: 1, question: 'Apakah bisa retur atau tukar ukuran?', answer: 'Bisa, maksimal 3 hari setelah barang diterima.' },
  { id: 2, question: 'Berapa ongkir ke luar kota?', answer: 'Ongkir mengikuti tarif kurir, dihitung saat checkout.' },
  { id: 3, question: 'Apakah ada garansi sablon?', answer: 'Garansi sablon 30 hari.' },
];

describe('pencarian FAQ', () => {
  it.each([
    ['kak kalau ukurannya kekecilan bisa tukar?', 1],
    ['ongkos kirim ke surabaya berapa', 2],
    ['sablonnya ada garansi ga', 3],
  ])('%s → FAQ #%i', (q, id) => {
    expect(searchFaqs(faqList, q)[0]?.id).toBe(id);
  });

  it('pertanyaan yang hanya berisi kata umum tidak mencocokkan apa pun', () => {
    expect(searchFaqs(faqList, 'halo kak, mau tanya dong')).toEqual([]);
  });
});

describe('tool info toko & FAQ', () => {
  const db = openDb(':memory:');
  const run = createCatalogExecutor(db);

  it('info yang belum diisi dikirim sebagai null, supaya AI tidak menebak', async () => {
    const data = JSON.parse((await run('info_toko', {})).content);
    expect(data).toMatchObject({
      alamat: null,
      pembayaran: null,
      jam_kerja: 'Jam kerja tidak diatur',
      sedang_buka: true,
    });
  });

  it('info yang diisi pemilik dan FAQ tersedia untuk AI', async () => {
    setSetting(db, 'store.details', {
      address: 'Jl. Contoh No. 1, Kota Fiktif',
      mapsUrl: '',
      contact: '',
      payment: 'Transfer bank dan QRIS',
      shipping: 'Kirim setiap hari kerja',
      notes: '',
    });
    createFaq(db, { question: 'Apakah bisa retur?', answer: 'Bisa, maksimal 3 hari.', active: true });
    createFaq(db, { question: 'Apakah bisa COD?', answer: 'Belum bisa.', active: false });

    const info = JSON.parse((await run('info_toko', {})).content);
    expect(info).toMatchObject({ alamat: 'Jl. Contoh No. 1, Kota Fiktif', pembayaran: 'Transfer bank dan QRIS' });

    const faq = JSON.parse((await run('cari_faq', { pertanyaan: 'bisa retur ga kak' })).content);
    expect(faq.faq).toEqual([{ pertanyaan: 'Apakah bisa retur?', jawaban: 'Bisa, maksimal 3 hari.' }]);
    // FAQ nonaktif tidak dipakai AI.
    expect(JSON.parse((await run('cari_faq', { pertanyaan: 'bisa COD?' })).content).faq).toEqual([]);
  });
});

const tmp = mkdtempSync(join(tmpdir(), 'haichat-store-'));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

describe('API info toko & jam kerja', () => {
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
  });
  afterEach(async () => {
    await app.close();
    await fake.close();
  });

  const closedAllWeek = (outsideHours: 'ai' | 'message') => ({
    enabled: true,
    outsideHours,
    days: Object.fromEntries(weekdays.map((d) => [d, { open: false, from: '08:00', to: '17:00' }])),
  });

  it('menyimpan detail toko dan menolak jam kerja yang tidak masuk akal', async () => {
    const details = {
      address: 'Jl. Contoh',
      mapsUrl: 'https://peta.contoh.test/x',
      contact: '',
      payment: 'QRIS',
      shipping: '',
      notes: '',
    };
    const saved = storeInfoSchema.parse(
      (await app.inject({ method: 'PUT', url: '/api/store/details', headers, payload: details })).json(),
    );
    expect(saved.details.payment).toBe('QRIS');

    const bad = await app.inject({
      method: 'PUT',
      url: '/api/store/hours',
      headers,
      payload: {
        ...defaultWorkingHours,
        days: { ...defaultWorkingHours.days, senin: { open: true, from: '17:00', to: '08:00' } },
      },
    });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().error).toContain('Jam tutup harus setelah jam buka');
  });

  it('FAQ bisa ditambah, diubah, dan dihapus', async () => {
    const created = (
      await app.inject({
        method: 'POST',
        url: '/api/faqs',
        headers,
        payload: { question: 'Bisa COD?', answer: 'Belum.', active: true },
      })
    ).json();
    await app.inject({
      method: 'PUT',
      url: `/api/faqs/${created.id}`,
      headers,
      payload: { question: 'Bisa COD?', answer: 'Bisa untuk dalam kota.', active: true },
    });
    let list = (await app.inject({ method: 'GET', url: '/api/faqs', headers })).json();
    expect(list[0].answer).toBe('Bisa untuk dalam kota.');
    await app.inject({ method: 'DELETE', url: `/api/faqs/${created.id}`, headers });
    list = (await app.inject({ method: 'GET', url: '/api/faqs', headers })).json();
    expect(list).toEqual([]);
  });

  async function conversations() {
    return z
      .array(conversationSummarySchema)
      .parse((await app.inject({ method: 'GET', url: '/api/conversations', headers })).json());
  }

  it('di luar jam kerja (mode pesan saja): pesan baku dikirim tanpa memanggil model, chat menunggu staf', async () => {
    await app.inject({ method: 'PUT', url: '/api/store/hours', headers, payload: closedAllWeek('message') });
    await app.inject({
      method: 'POST',
      url: '/api/simulator/inbound',
      headers,
      payload: { chatId: 'demo-malam', text: 'kak masih buka?' },
    });
    const [conv] = await until(conversations, (l) => l[0]?.mode === 'MENUNGGU_STAF');
    expect(conv?.handoffReason).toBe('Pesan masuk di luar jam kerja');
    expect(conv?.lastMessagePreview).toContain('di luar jam kerja');
    expect(fake.seen.filter((s) => s.body)).toEqual([]);
  });

  it('di luar jam kerja (mode AI): AI tetap menjawab', async () => {
    await app.inject({ method: 'PUT', url: '/api/store/hours', headers, payload: closedAllWeek('ai') });
    await app.inject({
      method: 'POST',
      url: '/api/simulator/inbound',
      headers,
      payload: { chatId: 'demo-malam', text: 'halo kak' },
    });
    const [conv] = await until(conversations, (l) => l[0]?.lastMessageSender === 'ai');
    expect(conv?.mode).toBe('AI');
    // Model diberi tahu toko sedang tutup.
    const sent = fake.seen.find((s) => s.body)?.body as { messages: { content: string }[] };
    expect(sent.messages[0]?.content).toContain('STATUS TOKO: sedang TUTUP');
  });

  it('di luar jam kerja (mode AI): bila diteruskan ke admin, pelanggan diberi tahu admin membalas pada jam kerja', async () => {
    await app.inject({ method: 'PUT', url: '/api/store/hours', headers, payload: closedAllWeek('ai') });
    await app.inject({
      method: 'POST',
      url: '/api/simulator/inbound',
      headers,
      payload: { chatId: 'demo-malam', text: 'saya mau refund' },
    });
    const [conv] = await until(conversations, (l) => l[0]?.mode === 'MENUNGGU_STAF');
    expect(conv?.lastMessagePreview).toContain('di luar jam kerja');
  });
});
