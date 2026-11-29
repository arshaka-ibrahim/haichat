import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { personaStateSchema, personaTemplates, playgroundResponseSchema } from '@haichat/shared';
import type { FastifyInstance } from 'fastify';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { openDb } from '../src/db/client.js';
import { createCatalogExecutor } from '../src/engine/catalog-tools.js';
import { demoProductRows } from '../src/products/demo-data.js';
import { applyImport } from '../src/products/import-service.js';
import { startFakeLlm } from './fake-llm.js';
import { owner, sessionCookie, TEST_SETUP_CODE } from './helpers.js';

const tmp = mkdtempSync(join(tmpdir(), 'haichat-persona-'));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

describe('tool katalog', () => {
  const db = openDb(':memory:');
  applyImport(db, demoProductRows);
  const run = createCatalogExecutor(db);

  it('menemukan produk dari kalimat pelanggan dan memformat harga', async () => {
    const res = await run('cari_produk', { kata: 'kaos polos anak ukuran xl' });
    const data = JSON.parse(res.content);
    expect(data.produk[0].nama).toBe('Kaos Polos Katun Ceria');
    const xl = data.produk[0].varian.find((v: { varian: string }) => v.varian === 'XL');
    expect(xl).toMatchObject({ varian: 'XL', harga: 'Rp50.000', stok: 'habis' });
    expect(typeof xl.varian_id).toBe('number');
  });

  it('memberi tahu model bila produk tidak ada', async () => {
    const res = await run('cari_produk', { kata: 'sepeda listrik' });
    expect(JSON.parse(res.content).produk).toEqual([]);
    expect(res.summary).toBe('tidak ditemukan');
  });

  it('stok tidak dilacak tidak dilaporkan sebagai tersedia', async () => {
    const data = JSON.parse((await run('cari_produk', { kata: 'kaus kaki' })).content);
    const stok: string = data.produk[0].varian[0].stok;
    expect(stok.startsWith('tidak dicatat')).toBe(true);
    expect(stok).not.toMatch(/^tersedia/);
  });

  it('produk tanpa harga tetap ditemukan dengan harga "tanya admin"', async () => {
    const r = applyImport(db, [{ produk: 'Brownies Fudgy', harga: 'tanya admin' }]);
    expect(r.created).toBe(1);
    const data = JSON.parse((await run('cari_produk', { kata: 'brownies' })).content);
    expect(data.produk[0]).toMatchObject({ nama: 'Brownies Fudgy', varian: [{ harga: 'tanya admin' }] });
    expect(data.produk[0].catatan_harga).toMatch(/serahkan ke admin/);
  });
});

describe('persona & playground', () => {
  let app: FastifyInstance;
  let headers: { cookie: string };
  let fake: Awaited<ReturnType<typeof startFakeLlm>>;
  const dataDir = join(tmp, 'app');

  beforeEach(async () => {
    rmSync(dataDir, { recursive: true, force: true });
    fake = await startFakeLlm();
    app = await buildApp({ dataDir, webDir: null }, { setupCode: TEST_SETUP_CODE, onSetupCode: () => {} });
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

  async function connect(url = fake.url, role = 'primary') {
    const res = await app.inject({
      method: 'PUT',
      url: `/api/llm/${role}`,
      headers,
      payload: { preset: 'custom', baseUrl: url, apiKey: 'sk-uji-1234', model: 'model-a' },
    });
    expect(res.statusCode, res.body).toBe(200);
  }

  it('menyimpan persona sebagai versi, tanpa versi baru bila isinya sama, dan bisa dipulihkan', async () => {
    const p1 = { ...personaTemplates.umum.persona, aiName: 'Rani' };
    await app.inject({ method: 'PUT', url: '/api/persona', headers, payload: p1 });
    await app.inject({ method: 'PUT', url: '/api/persona', headers, payload: p1 });
    await app.inject({ method: 'PUT', url: '/api/persona', headers, payload: { ...p1, aiName: 'Dewi' } });

    let state = personaStateSchema.parse((await app.inject({ method: 'GET', url: '/api/persona', headers })).json());
    expect(state.history.map((h) => h.aiName)).toEqual(['Dewi', 'Rani']);
    expect(state.current?.createdBy).toBe(owner.name);

    const oldId = state.history[1]?.id;
    await app.inject({ method: 'POST', url: `/api/persona/restore/${oldId}`, headers });
    state = personaStateSchema.parse((await app.inject({ method: 'GET', url: '/api/persona', headers })).json());
    expect(state.current?.persona.aiName).toBe('Rani');
    expect(state.history).toHaveLength(3);
  });

  it('pratinjau prompt memakai persona yang sedang diedit', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/persona/preview',
      headers,
      payload: { persona: { ...personaTemplates.jasa.persona, aiName: 'Bima' } },
    });
    expect(res.json().prompt).toContain('Kamu adalah Bima');
  });

  it('playground meminta model diatur dulu', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/playground',
      headers,
      payload: { messages: [{ from: 'customer', text: 'halo' }] },
    });
    expect(res.statusCode).toBe(409);
    expect(res.json().error).toContain('Model AI');
  });

  it('menjawab tanya harga dari data produk lewat tool', async () => {
    await connect();
    await app.inject({ method: 'POST', url: '/api/demo/products', headers });
    const res = await app.inject({
      method: 'POST',
      url: '/api/playground',
      headers,
      payload: { messages: [{ from: 'customer', text: 'Celana Jogger harga berapa?' }] },
    });
    const body = playgroundResponseSchema.parse(res.json());
    expect(body.outcome).toBe('reply');
    expect(body.bubbles.map((b) => b.text)).toEqual(['Celana Jogger Santai harganya Rp75.000 Kak.']);
    expect(body.trace[0]).toMatchObject({ tool: 'cari_produk', summary: '1 produk: Celana Jogger Santai' });
    expect(body.usedFallback).toBe(false);

    // Prompt sistem yang dikirim ke model memuat aturan wajib.
    const sent = fake.seen.find((s) => s.body)?.body as { messages: { role: string; content: string }[] };
    expect(sent.messages[0]?.content).toContain('ATURAN WAJIB');
  });

  it('diskon karangan ditolak pemeriksa dan pelanggan menerima jawaban jujur', async () => {
    await connect();
    await app.inject({ method: 'POST', url: '/api/demo/products', headers });
    const res = await app.inject({
      method: 'POST',
      url: '/api/playground',
      headers,
      payload: { messages: [{ from: 'customer', text: 'Topi bucket ada diskon nggak?' }] },
    });
    const body = playgroundResponseSchema.parse(res.json());
    expect(body.outcome).toBe('reply');
    expect(body.attempts[0]?.draft).toContain('diskon 20%');
    expect(body.attempts[0]?.issues.map((i) => i.kind).sort()).toEqual(['harga', 'persen', 'promo']);
    expect(body.bubbles.map((b) => b.text).join(' ')).toBe(
      'Maaf Kak, saat ini tidak ada diskon. Topi Bucket Mini harganya Rp35.000.',
    );
  });

  it('permintaan refund langsung diserahkan ke staf', async () => {
    await connect();
    const res = await app.inject({
      method: 'POST',
      url: '/api/playground',
      headers,
      payload: { messages: [{ from: 'customer', text: 'Saya mau refund kak' }] },
    });
    const body = playgroundResponseSchema.parse(res.json());
    expect(body.outcome).toBe('handoff');
    expect(body.handoffReason).toContain('refund');
  });

  it('beralih ke model cadangan bila model utama tidak bisa dihubungi', async () => {
    const dead = await startFakeLlm();
    const deadUrl = dead.url;
    await dead.close();
    await connect(deadUrl);
    await connect(fake.url, 'fallback');
    const res = await app.inject({
      method: 'POST',
      url: '/api/playground',
      headers,
      payload: { messages: [{ from: 'customer', text: 'topi' }] },
    });
    const body = playgroundResponseSchema.parse(res.json());
    expect(body.usedFallback).toBe(true);
  }, 15_000);
});

describe('tool kirim_foto_produk', () => {
  it('mengirim foto milik produk aktif; produk tanpa foto dijawab terus terang', async () => {
    const { saveProduct } = await import('../src/products/repo.js');
    const db = openDb(':memory:');
    const run = createCatalogExecutor(db);
    const base = {
      description: '',
      categoryId: null,
      status: 'active' as const,
      options: [],
      variants: [{ optionValues: {}, sku: null, price: 10_000, stock: null, active: true }],
    };
    const photos = ['c'.repeat(32).concat('.jpg'), 'd'.repeat(32).concat('.png')];
    const withPhoto = saveProduct(db, { ...base, name: 'Kue Lapis', images: photos });
    const noPhoto = saveProduct(db, { ...base, name: 'Kue Polos' });

    const found = JSON.parse((await run('cari_produk', { kata: 'kue lapis' })).content);
    expect(found.produk[0].jumlah_foto).toBe(2);

    const sent = await run('kirim_foto_produk', { id: withPhoto.id });
    expect(sent.images).toEqual(photos);
    expect(JSON.parse(sent.content)).toMatchObject({ ok: true, foto_dikirim: 2 });

    const none = await run('kirim_foto_produk', { id: noPhoto.id });
    expect(none.images).toBeUndefined();
    expect(JSON.parse(none.content).ok).toBe(false);
  });
});

describe('persona lama', () => {
  it('versi yang disimpan sebelum ada pesan komplain dibaca dengan pesan komplain kosong', async () => {
    const { personaVersions } = await import('../src/db/schema.js');
    const { getActivePersona } = await import('../src/persona/repo.js');
    const db = openDb(':memory:');
    const { complaint: _, ...oldMessages } = personaTemplates.umum.persona.messages;
    db.db
      .insert(personaVersions)
      .values({
        data: { ...personaTemplates.umum.persona, messages: oldMessages } as never,
        createdAt: new Date().toISOString(),
        createdBy: null,
      })
      .run();
    expect(getActivePersona(db).messages.complaint).toBe('');
  });
});
